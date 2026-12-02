import type { Project, Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import { isCycle, NO_PROGRESS_MS } from '../shared/thread-watch.ts'
import { PROBE_AFTER_MS, type ThreadLife } from '../shared/thread-life.ts'
import type { LifeProbe, LifeTarget } from './life-probe.ts'
import { runProgressOf, varietyOf } from './run-tools.ts'

/**
 * Keeps `t.life` of the threads the watcher may be about to warn about. Only those are looked
 * at: with every thread signalling and moving on, no process is listed at all.
 */

export interface LifeHost {
  state: { projects: Project[] }
  handles?: Map<string, Pick<RunHandle, 'pid'>>
  touch(): void
}

/** this many equal calls and it is worth knowing whether something works behind them */
const REPEATS_TO_PROBE = 3
/** the lack of progress is looked into this long before it would warn: judging takes two samples */
const PROGRESS_LEAD_MS = 90_000

function suspect(t: Thread, now: number): boolean {
  if (t.state !== 'running' || t.approval) return false
  if (now - Date.parse(t.aliveAt ?? t.updatedAt) >= PROBE_AFTER_MS) return true
  const seen = runProgressOf(t)
  if (seen.repeats >= REPEATS_TO_PROBE) return true
  const stuck = now - (seen.progressAt || Date.parse(t.runAt ?? t.updatedAt))
  const { recent, distinct } = varietyOf(seen)
  return stuck >= NO_PROGRESS_MS - PROGRESS_LEAD_MS && isCycle(recent, distinct.length)
}

/** One look per call, never two at once: while one is in flight the next is skipped. */
export function createLifeSampler(host: LifeHost, probe: LifeProbe): (now: number) => Promise<void> {
  let busy = false
  return async (now) => {
    if (busy) return
    busy = true
    let changed = false
    const set = (t: Thread, life: ThreadLife | undefined) => {
      if (t.life?.active === life?.active && t.life?.work === life?.work) return
      t.life = life
      changed = true
    }
    try {
      const targets: LifeTarget[] = []
      const asked: { key: string; t: Thread; handle: Pick<RunHandle, 'pid'> }[] = []
      for (const p of host.state.projects) {
        for (const t of p.threads) {
          const handle = host.handles?.get(t.id)
          const pid = !p.demo && p.path && suspect(t, now) ? handle?.pid?.() : undefined
          if (!handle || !pid) {
            set(t, undefined)
            continue
          }
          const key = `${p.id}/${t.id}`
          targets.push({ key, pid, root: p.path!, now })
          asked.push({ key, t, handle })
        }
      }
      // called even with nothing to look at, so it forgets the samples of the ones that left
      const found = await probe(targets).catch(() => new Map<string, ThreadLife>())
      // the run may have ended or started over while the probe looked
      for (const a of asked) set(a.t, a.t.state === 'running' && host.handles?.get(a.t.id) === a.handle ? found.get(a.key) : undefined)
    } finally {
      busy = false
      if (changed) host.touch()
    }
  }
}

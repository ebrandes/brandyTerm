import type { Message, Project, Thread } from '../shared/types.ts'
import { detectStall } from '../shared/thread-watch.ts'
import { diagLog } from './diag-log.ts'
import { createLifeProbe, type LifeProbe } from './life-probe.ts'
import { nextQueued } from './message-queue.ts'
import { runProgressOf } from './run-tools.ts'
import { createLifeSampler, type LifeHost } from './thread-life-watch.ts'

/**
 * Looks at the running threads from time to time and marks the ones that seem stuck. It only
 * warns (on the thread, in the run log and with one note in the coordinator chat): it never
 * cancels anything and never starts a model turn.
 */

export const WATCH_EVERY_MS = 30_000

export interface WatchHost extends LifeHost {
  msg(author: Message['author'], text: string): Message
}

function check(t: Thread, now: number): ReturnType<typeof detectStall> {
  if (t.state !== 'running') return undefined
  const start = Date.parse(t.runAt ?? t.updatedAt)
  const seen = runProgressOf(t)
  const waiting = nextQueued(t)
  return detectStall({
    now,
    approval: !!t.approval,
    aliveAt: Date.parse(t.aliveAt ?? t.updatedAt),
    progressAt: seen.progressAt || start,
    actions: seen.actions,
    repeat: { label: seen.last, count: seen.repeats },
    life: t.life,
    // a message that was already waiting when the turn started counts from its start
    queuedSince: waiting && Math.max(Date.parse(waiting.time), start)
  })
}

/** One pass over every thread; true when some warning appeared, changed or went away. */
export function checkThreads(host: WatchHost, now: number): boolean {
  let changed = false
  for (const p of host.state.projects) {
    if (p.demo) continue
    for (const t of p.threads) {
      const found = check(t, now)
      if (found?.kind === t.watch?.kind) {
        // same episode: only the numbers in the text move
        if (found && t.watch && found.detail !== t.watch.detail) {
          t.watch.detail = found.detail
          changed = true
        }
        continue
      }
      changed = true
      const first = !t.watch
      if (!found) {
        t.watch = undefined
        continue
      }
      t.watch = { ...found, since: t.watch?.since ?? new Date(now).toISOString() }
      diagLog('runs', 'warn', 'watch', { project: p.id, thread: t.id, kind: found.kind, detail: found.detail, life: t.life })
      if (first) p.messages.push(host.msg('system', `Olheiro: a thread “${t.title}” precisa de atenção. ${found.detail} Abra a thread para cancelar, redirecionar ou retomar.`))
    }
  }
  if (changed) host.touch()
  return changed
}

export function startWatchdog(host: WatchHost, every = WATCH_EVERY_MS, clock: () => number = Date.now, probe: LifeProbe = createLifeProbe()): () => void {
  const sample = createLifeSampler(host, probe)
  let stopped = false
  // signs of life first; with a look still in flight, what is known so far is judged
  const timer = setInterval(() => void sample(clock()).then(() => void (stopped || checkThreads(host, clock()))), every)
  timer.unref?.()
  return () => {
    stopped = true
    clearInterval(timer)
  }
}

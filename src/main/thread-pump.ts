import type { Project, Thread } from '../shared/types.ts'
import type { WaitReason } from '../shared/memory-admit.ts'
import type { RunHandle } from './adapters/types.ts'

export type AdmitResult = { ok: true } | { ok: false; reason: WaitReason }

/** What the queue needs from the engine. */
export interface PumpHost {
  handles: Map<string, RunHandle>
  /** may one more thread start now (the whole machine counted) */
  admit(): AdmitResult
  /** starts a queued thread (may throw) */
  start(p: Project, t: Thread): void
  /** a thread just started: the next one waits for it to show what it takes */
  started(t: Thread): void
  /** reports a thread that could not start */
  fail(p: Project, text: string, t?: Thread): void
  touch(): void
  /** starts finished threads that have messages waiting, while admitted */
  wake?(p: Project): void
  /** a queued thread that must wait for another one */
  blocked?(p: Project, t: Thread): boolean
}

/**
 * A thread takes a slot while it runs. One that already answered and only waits for its
 * background tasks does not: it is idle, and holding the line for up to 30 minutes would
 * leave accepted threads queued. Counted again on every call.
 */
const takesSlot = (handles: Map<string, RunHandle>, t: Thread): boolean => t.state === 'running' && !handles.get(t.id)?.held?.()

/** threads holding a slot, all the projects together */
export function runningCount(handles: Map<string, RunHandle>, projects: Project[]): number {
  let n = 0
  for (const p of projects) for (const t of p.threads) if (takesSlot(handles, t)) n++
  return n
}

/**
 * Starts queued threads, in order, while the host admits them; the ones left keep the reason.
 * A start that throws fails only that thread.
 */
export function pumpThreads(host: PumpHost, p: Project): void {
  host.wake?.(p)
  // once refused, the rest wait too: a later thread does not pass an earlier one
  let refused: WaitReason | undefined
  for (const t of p.threads) {
    if (t.state !== 'queued' || host.blocked?.(p, t)) {
      if (t.wait) t.wait = undefined
      continue
    }
    if (!refused) {
      const d = host.admit()
      if (!d.ok) refused = d.reason
    }
    if (refused) {
      t.wait = refused
      continue
    }
    t.wait = undefined
    try {
      host.start(p, t)
      host.started(t)
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      t.state = 'failed'
      t.note = `Não consegui iniciar: ${why}`.slice(0, 200)
      host.handles.delete(t.id)
      host.fail(p, `Não consegui iniciar a thread “${t.title}”: ${why}`, t)
    }
  }
  host.touch()
}

import { MAX_ACTIVE_THREADS, type Project, type Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'

/** What the queue needs from the engine. */
export interface PumpHost {
  handles: Map<string, RunHandle>
  /** starts a queued thread (may throw) */
  start(p: Project, t: Thread): void
  /** reports a thread that could not start */
  fail(p: Project, text: string, t?: Thread): void
  touch(): void
  /** starts finished threads that have messages waiting; returns the new count of active threads */
  wake?(p: Project, active: number): number
  /** a queued thread that must wait for another one */
  blocked?(p: Project, t: Thread): boolean
}

/**
 * A thread takes a slot while it runs. One that already answered and only waits for its
 * background tasks does not: it is idle, and holding the line for up to 30 minutes would
 * leave accepted threads queued. Counted again on every call.
 */
const takesSlot = (host: PumpHost, t: Thread): boolean => t.state === 'running' && !host.handles.get(t.id)?.held?.()

/** Starts queued threads, in order, up to MAX_ACTIVE_THREADS. A start that throws fails only that thread. */
export function pumpThreads(host: PumpHost, p: Project): void {
  let active = p.threads.filter((t) => takesSlot(host, t)).length
  if (host.wake) active = host.wake(p, active)
  for (const t of p.threads) {
    if (active >= MAX_ACTIVE_THREADS) break
    if (t.state !== 'queued' || host.blocked?.(p, t)) continue
    try {
      host.start(p, t)
      active++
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

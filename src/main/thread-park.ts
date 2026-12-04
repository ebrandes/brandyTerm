import type { Project, Thread } from '../shared/types.ts'
import { RESUME_TEXT, type InterruptHost } from './thread-interrupt.ts'
import { clearTools } from './run-tools.ts'
import { clearUses } from './thread-usage.ts'
import { takeBatch } from './message-queue.ts'
import { deliverBatch } from './thread-queue.ts'

/**
 * "Interromper e retomar depois", the user's answer to critical memory: stops the turn in progress
 * as "Interromper e enviar" does, but starts nothing. The thread goes back in line, waiting for
 * memory, and the queue resumes it in the same session. Nothing parks a thread by itself.
 */

export interface ParkHost extends InterruptHost {
  /** the thread stopped running: the gate stops measuring it and the queues may go */
  ended(t: Thread): void
  touch(): void
}

export const PARKED_NOTE = 'Pausada para liberar memória. Retoma sozinha quando houver folga.'

export function parkThread(host: ParkHost, projectId: string, threadId: string): void {
  const p = host.state.projects.find((x) => x.id === projectId)
  const t = p?.threads.find((x) => x.id === threadId)
  if (!p || !t || t.state !== 'running') return
  const held = new Set((t.queued ?? []).filter((q) => q.state === 'held').map((q) => q.id))
  host.approvals.drop(t)
  const handle = host.handles.get(t.id)
  // the old run, when it closes, finds it is not the current one: it changes nothing but the bill
  host.handles.delete(t.id)
  // the cancel gives back what was never read and holds the queue, as a user cancel would
  handle?.cancel()
  // what was waiting goes with the resumed run
  for (const q of t.queued ?? []) if (!held.has(q.id)) q.state = 'queued'
  t.state = 'queued'
  t.parked = true
  t.wait = 'memory'
  t.note = PARKED_NOTE
  t.question = undefined
  t.watch = undefined
  t.life = undefined
  clearTools(t)
  clearUses(t)
  // memory is still tight when the queue looks: the refusal makes the gate repump once it frees
  host.ended(t)
  host.touch()
}

/**
 * How the queue starts a parked thread: in its session, told it was interrupted, with the messages
 * that were waiting at the park (as in interruptAndSend). While its request waits for the synthesis,
 * the end of the new turn still counts for it.
 */
export function resumeParked(host: Pick<InterruptHost, 'startThread' | 'msg'>, p: Project, t: Thread): void {
  t.parked = undefined
  const turn = deliverBatch(host.msg.bind(host), p, t, takeBatch(t), RESUME_TEXT)
  host.startThread(p, t, turn.prompt, p.synthesized.includes(t.requestId), turn.attachments)
}

import type { Attachment, Project, Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import type { ThreadApprovals } from './approvals.ts'
import { takeBatch } from './message-queue.ts'
import type { RunHost } from './thread-run.ts'
import { followUp } from './thread-queue.ts'

/**
 * "Interromper e enviar" (and "Retomar" when nothing is waiting): stops the turn in progress and
 * starts another one in the same session with the queued messages. Unlike a cancel, the thread
 * never stops: no synthesis, no held queue.
 */

export const RESUME_TEXT = 'Você foi interrompido pelo usuário. Continue de onde parou; se estava repetindo a mesma ação sem avançar, mude de abordagem ou diga o que está travando.'

export interface InterruptHost {
  state: { projects: Project[] }
  handles: Map<string, RunHandle>
  approvals: Pick<ThreadApprovals, 'drop'>
  msg: RunHost['msg']
  startThread(p: Project, t: Thread, prompt: string, direct: boolean, attachments?: Attachment[]): void
}

export function interruptAndSend(host: InterruptHost, projectId: string, threadId: string): void {
  const p = host.state.projects.find((x) => x.id === projectId)
  const t = p?.threads.find((x) => x.id === threadId)
  if (!p || !t || t.state !== 'running') return
  const held = new Set((t.queued ?? []).filter((q) => q.state === 'held').map((q) => q.id))
  host.approvals.drop(t)
  // the handle's cancel gives back what was never read and holds the queue, as a user cancel would
  host.handles.get(t.id)?.cancel()
  for (const q of t.queued ?? []) if (!held.has(q.id)) q.state = 'queued'
  const batch = takeBatch(t)
  for (const q of batch) t.messages.push(host.msg('user', q.text, { attachments: q.attachments }))
  const text = batch.map((q) => q.text).join('\n\n') || RESUME_TEXT
  const turn = followUp(p, t, text, batch.flatMap((q) => q.attachments ?? []), !!batch[0]?.raw)
  t.question = undefined
  // while its request waits for the synthesis, the end of the new turn must still count for it
  const direct = p.synthesized.includes(t.requestId)
  // replaces the handle at once: the old run, when it closes, finds it is not the current one
  host.startThread(p, t, turn.prompt, direct, turn.attachments)
}

import { extractQuestion } from '../shared/ask-question.ts'
import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import { enqueueMessage, nextQueued, putBack, takeBatch, takeQueued } from './message-queue.ts'
import { firstPrompt } from './phases.ts'

/** How the queued messages of a thread reach its agent: during a turn when it can take them, else after it. */

type NewMessage = (author: Message['author'], text: string, extra?: Partial<Message>) => Message

/** a message handed to the running turn; `read()` tells whether the agent took it */
export interface Sent {
  item: QueuedMessage
  messageId: string
  read: () => boolean
}

const userMessage = (msg: NewMessage, item: QueuedMessage): Message => msg('user', item.text, { attachments: item.attachments })

/** The prompt and files of a new turn asked by the user on an existing thread. */
export function followUp(p: Project, t: Thread, text: string, atts: Attachment[], raw: boolean): { prompt: string; attachments: Attachment[] } {
  const fresh = !t.sessionId
  const restart = () => [firstPrompt(p, t), t.handoff, `Mensagem do usuário:\n${text}`].filter(Boolean).join('\n\n')
  const prompt = raw || !fresh ? text : restart()
  // a thread without a session (interrupted before starting) gets its original files again
  return { prompt, attachments: fresh && !raw ? [...(t.attachments ?? []), ...atts] : atts }
}

/** A question no reply carries (found only in the summary) is written down before its answer: the card goes away with it. */
function recordQuestion(msg: NewMessage, t: Thread): void {
  const question = t.question?.text
  const reply = t.messages.findLast((m) => m.author === 'agent' && !m.plan)
  if (!question || (reply && extractQuestion(reply.text)?.text === question)) return
  t.messages.push(msg('system', `Pergunta: ${question}`))
}

/** A message for a thread: it waits in line while the thread is busy (true), else starts a turn with it. */
export function deliverToThread(msg: NewMessage, p: Project, t: Thread, text: string, atts: Attachment[], raw: boolean, start: (prompt: string, attachments: Attachment[]) => void): boolean {
  if (t.state === 'running' || t.state === 'queued') {
    enqueueMessage(t, { text, attachments: atts, raw })
    return true
  }
  recordQuestion(msg, t)
  t.messages.push(msg('user', text, { attachments: atts.length ? atts : undefined }))
  t.question = undefined
  const turn = followUp(p, t, text, atts, raw)
  start(turn.prompt, turn.attachments)
  return false
}

/** Hands the queued messages to the running turn, in order, until one has to wait for its end. */
export function midTurn(msg: NewMessage, t: Thread, push: RunHandle['push'], sent: Sent[]): boolean {
  let any = false
  for (let item = nextQueued(t); push && item && !item.raw; item = nextQueued(t)) {
    const read = push(item.text, item.attachments ?? [])
    if (!read) break
    takeQueued(t, item.id)
    const message = userMessage(msg, item)
    t.messages.push(message)
    sent.push({ item, messageId: message.id, read })
    any = true
  }
  return any
}

/** The turn is over: what was handed to it and never read leaves the chat and goes back to the queue. */
export function returnUnread(t: Thread, sent: Sent[]): void {
  const unread = sent.splice(0).filter((s) => !s.read())
  if (!unread.length) return
  const gone = new Set(unread.map((s) => s.messageId))
  t.messages = t.messages.filter((m) => !gone.has(m.id))
  putBack(t, unread.map((s) => s.item))
}

/** After a turn that ended well: starts the next one with what is queued, in the same session. False when nothing is. */
export function afterTurn(msg: NewMessage, p: Project, t: Thread, next: (prompt: string, attachments: Attachment[]) => void): boolean {
  const batch = takeBatch(t)
  if (!batch.length) return false
  for (const item of batch) t.messages.push(userMessage(msg, item))
  const text = batch.map((q) => q.text).join('\n\n')
  const turn = followUp(p, t, text, batch.flatMap((q) => q.attachments ?? []), !!batch[0].raw)
  t.question = undefined
  next(turn.prompt, turn.attachments)
  return true
}

import { extractQuestion } from '../shared/ask-question.ts'
import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import { enqueueMessage, nextQueued, putBack, takeBatch, takeQueued } from './message-queue.ts'
import { firstPrompt } from './phases.ts'
import { pickInLine } from '../shared/model-choice.ts'
import { runsWith, takeChoices } from './thread-pick.ts'

/** How the queued messages of a thread reach its agent: during a turn when it can take them, else after it. */

type NewMessage = (author: Message['author'], text: string, extra?: Partial<Message>) => Message

/** a message handed to the running turn; `read()` tells whether the agent took it */
export interface Sent {
  item: QueuedMessage
  messageId: string
  read: () => boolean
}

const userMessage = (msg: NewMessage, item: QueuedMessage, text = item.text): Message => msg('user', text, { attachments: item.attachments })

/** said to a planning session that goes on after the user chose its model */
export const PLAN_ENDED = 'O usuário escolheu o modelo e o esforço: a fase de plano acabou. Siga para o objetivo (agora pode editar arquivos e rodar comandos), sem devolver outro plano.'

/** The prompt and files of a new turn asked by the user on an existing thread. */
export function followUp(p: Project, t: Thread, text: string, atts: Attachment[], raw: boolean, endedPlan = false): { prompt: string; attachments: Attachment[] } {
  const fresh = !t.sessionId
  const restart = () => [firstPrompt(p, t), t.handoff, `Mensagem do usuário:\n${text}`].filter(Boolean).join('\n\n')
  const prompt = raw ? text : fresh ? restart() : [endedPlan && PLAN_ENDED, text].filter(Boolean).join('\n\n')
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
export function deliverToThread(msg: NewMessage, p: Project, t: Thread, text: string, atts: Attachment[], raw: boolean, start: (prompt: string, attachments: Attachment[]) => void, byUser = false): boolean {
  if (t.state === 'running' || t.state === 'queued') {
    enqueueMessage(t, { text, attachments: atts, raw, byUser })
    return true
  }
  recordQuestion(msg, t)
  const { texts: [said], endedPlan } = takeChoices(t, [{ text, byUser, raw }])
  t.messages.push(msg('user', said, { attachments: atts.length ? atts : undefined }))
  t.question = undefined
  const turn = followUp(p, t, said, atts, raw, endedPlan)
  start(turn.prompt, turn.attachments)
  return false
}

/** Hands the queued messages to the running turn, in order, until one has to wait for its end. */
export function midTurn(msg: NewMessage, t: Thread, push: RunHandle['push'], sent: Sent[]): boolean {
  let any = false
  for (let item = nextQueued(t); push && item && !item.raw; item = nextQueued(t)) {
    // a change of model or effort cannot reach a turn already running: it waits for the next one
    const chosen = pickInLine(t.agent, item)
    if (chosen && !runsWith(t, chosen.pick)) break
    const said = chosen?.text ?? item.text
    const read = push(said, item.attachments ?? [])
    if (!read) break
    takeQueued(t, item.id)
    const message = userMessage(msg, item, said)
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
  const turn = deliverBatch(msg, p, t, batch)
  t.question = undefined
  next(turn.prompt, turn.attachments)
  return true
}

/** Messages leaving the line together: they enter the chat and make one turn. `empty`: said when there is no text. */
export function deliverBatch(msg: NewMessage, p: Project, t: Thread, batch: QueuedMessage[], empty = ''): { prompt: string; attachments: Attachment[] } {
  const { texts, endedPlan } = takeChoices(t, batch)
  batch.forEach((item, i) => t.messages.push(userMessage(msg, item, texts[i])))
  return followUp(p, t, texts.join('\n\n') || empty, batch.flatMap((q) => q.attachments ?? []), !!batch[0]?.raw, endedPlan)
}

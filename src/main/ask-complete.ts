// No question reaches the coordinator chat raw: a poor one goes back to its thread once, to be
// rewritten in a silent turn, and what is still missing the app fills with what it knows.
import { enrichQuestion, missingParts } from '../shared/ask-context.ts'
import { asksForApply } from '../shared/apply-pending.ts'
import { extractQuestion } from '../shared/ask-question.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import { askMessage, awaitUser } from './settle.ts'
import type { SilentResult } from './thread-report.ts'
import { completeAskPrompt } from './thread-report-text.ts'

type Question = NonNullable<Thread['question']>
type MakeMsg = (author: Message['author'], text: string, extra?: Partial<Message>) => Message

export interface AskHost {
  msg: MakeMsg
  touch(): void
  reporter: {
    /** a silent turn in the thread's session; false when it cannot run. No result: it was dropped */
    complete(p: Project, t: Thread, prompt: string, done: (res?: SilentResult) => void): boolean
  }
}

/** puts the question on the thread and its card in the chat: the card answers exactly this text */
function publish(p: Project, t: Thread, q: Question, msg: MakeMsg): void {
  awaitUser(t, q)
  p.messages.push(askMessage(t, q, msg))
}

const count = (q: Question): number => 1 + (q.more?.length ?? 0)

/** the rewrite, when it is a question that still asks every decision */
function rewritten(res: SilentResult | undefined, original: Question): Question | undefined {
  const q = res?.ok ? extractQuestion(res.text) : undefined
  return q && count(q) === count(original) ? q : undefined
}

/**
 * Shows the question of a thread that just stopped to wait. `reply` is what the thread said,
 * the source for what the app fills in. A thread is asked to complete it at most once.
 */
export function postQuestion(host: AskHost, p: Project, t: Thread, q: Question, reply: string): void {
  const show = (found: Question) => {
    publish(p, t, missingParts(found).length ? enrichQuestion(t, found, reply) : found, host.msg)
    host.touch()
  }
  const missing = missingParts(q)
  // a request to approve in the apply queue is tied to the queue by its words: it stays as it is
  if (!missing.length || !t.sessionId || asksForApply({ question: q.text, more: q.more })) return show(q)
  const pending: Question = { ...q, preparing: true }
  const started = host.reporter.complete(p, t, completeAskPrompt(q, missing), (res) => {
    // the user answered or closed the thread meanwhile: there is nothing left to ask
    if (t.state !== 'waiting' || t.question !== pending) return
    show(rewritten(res, q) ?? q)
  })
  if (!started) return show(q)
  t.question = pending
  t.note = 'Preparando a pergunta…'
  host.touch()
}

/** On load: a question the app was still completing when it closed gets its card now. */
export function publishUnfinished(p: Project, msg: MakeMsg): void {
  for (const t of p.threads) {
    if (t.state !== 'waiting' || !t.question?.preparing) continue
    const reply = t.messages.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? ''
    publish(p, t, enrichQuestion(t, t.question, reply), msg)
  }
}

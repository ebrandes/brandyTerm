import { OPEN_DECISION } from '../shared/apply-pending.ts'
import { shortObjective } from '../shared/ask-display.ts'
import { pendingDecision } from '../shared/ask-detect.ts'
import { contextFailure, contextFailText, type ContextFailure } from '../shared/context-fail.ts'
import type { Message, Thread } from '../shared/types.ts'
import type { AgentEvent } from './adapters/types.ts'
import { extractPending, extractReview, extractQuestion, extractSummary } from './coordinator.ts'
import { nextQueued } from './message-queue.ts'
import { halfway, leftRunning, stoppedHalfway } from './settle-halfway.ts'
import { buildHandoff } from './thread-handoff.ts'

type MakeMsg = (author: Message['author'], text: string, extra?: Partial<Message>) => Message

/** a turn that ended "well" and said nothing; the agent may still have used tools */
export const NO_REPLY = 'O agente encerrou o turno sem responder; confira se o pedido foi atendido ou envie de novo.'

/**
 * Moves a finished thread to its final state from the run's last event:
 * done, waiting (it left decisions with the user: PERGUNTA: lines, questions in free text or a
 * closing summary that says so), interrupted (it stopped halfway, see settle-halfway.ts) or failed.
 * A cancelled thread stays cancelled.
 * Returns the question when the thread now waits for the user.
 */
export function settleThread(t: Thread, done: Extract<AgentEvent, { kind: 'done' }> | undefined, msg: MakeMsg): Thread['question'] {
  if ((t.state as string) === 'cancelled') {
    t.note = 'Cancelado'
    return undefined
  }
  if (!done?.ok) {
    t.state = 'failed'
    const full = contextFailure(done?.error)
    if (full) {
      outOfContext(t, full, done!.error!, msg)
      return undefined
    }
    // the new session got going: what failed now is something else
    if (t.sessionId) t.handoff = undefined
    t.note = done?.error ?? 'falhou'
    t.messages.push(msg('system', `Falhou: ${t.note}`, { isError: true }))
    return undefined
  }
  // with a message waiting, the thread goes straight on
  const stop = nextQueued(t) ? undefined : halfway(t, done)
  if (!done.text.trim()) {
    if (stop) stoppedHalfway(t, stop, msg)
    else unanswered(t, msg)
    return undefined
  }
  t.handoff = undefined
  t.messages.push(msg('agent', done.text))
  const summary = extractSummary(done.text)
  const pending = extractPending(done.text)
  const q = extractQuestion(done.text) ?? openDecision(`${summary ?? ''}\n${pending ?? ''}`)
  if (q) {
    awaitUser(t, q)
    return q
  }
  if (stop) {
    stoppedHalfway(t, stop, msg)
    return undefined
  }
  t.state = 'done'
  t.note = undefined
  t.summary = summary
  // auto-resolve: nothing left to do closes the thread; anything pending keeps it open
  t.pending = pending ?? leftRunning(done)
  t.resolved = !t.pending
  t.review = extractReview(done.text)
  return undefined
}

/**
 * The session cannot go on: it is dropped (resuming it would hit the same wall) and the next one
 * starts from a handoff. Nothing is retried by itself.
 */
function outOfContext(t: Thread, kind: ContextFailure, error: string, msg: MakeMsg): void {
  const { note, what, next } = contextFailText(kind, !!t.handoff)
  const tasks = t.tasks?.length ? t.tasks : t.todos
  const files = t.files?.length ?? 0
  const kept = [
    t.plan?.text && 'o plano',
    tasks.length && `${tasks.filter((x) => x.status === 'completed').length} de ${tasks.length} tarefas concluídas`,
    files && (files === 1 ? '1 arquivo alterado' : `${files} arquivos alterados`)
  ].filter(Boolean)
  const saved = `O que já foi feito não é desfeito${kept.length ? `: ${kept.join(', ')}` : ''}.`
  t.note = note
  t.handoff = buildHandoff(t)
  t.sessionId = undefined
  t.messages.push(msg('system', [what, saved, next, `Detalhe técnico: ${error}`].join('\n\n'), { isError: true }))
}

/** Done, but with no answer to rely on, so not resolved. A command ("/…") may well have none. */
function unanswered(t: Thread, msg: MakeMsg): void {
  const command = !!t.messages.findLast((m) => m.author === 'user')?.text.startsWith('/')
  t.state = 'done'
  t.note = undefined
  t.pending = command ? undefined : NO_REPLY
  t.resolved = command
  if (!command) t.messages.push(msg('system', NO_REPLY))
}

/** The question of a summary that only says a decision of the user is still open. */
export function openDecision(summary: string): Thread['question'] {
  const open = pendingDecision(summary)
  return open ? { text: `${OPEN_DECISION}${open}` } : undefined
}

export function awaitUser(t: Thread, q: NonNullable<Thread['question']>): void {
  t.state = 'waiting'
  t.question = q
  t.note = 'Aguardando sua resposta'
  t.summary = undefined
  t.resolved = false
}

/** The card the coordinator chat shows for a thread that waits. */
export function askMessage(t: Thread, q: NonNullable<Thread['question']>, msg: MakeMsg): Message {
  const { text: question, preparing, ...rest } = q
  const who = { title: t.title, objective: shortObjective(t.objective) }
  return msg('agent', `A thread “${t.title}” precisa de uma decisão sua.`, { ask: { threadId: t.id, question, ...rest, ...who } })
}

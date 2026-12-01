import { extractQuestions } from './ask-detect.ts'
import type { Message, Thread } from './types.ts'

const QUESTION = /^\s*PERGUNTA:\s*(.+)$/im
const OPTIONS = /^\s*OPCOES:\s*(.+)$/im
/** the lines that only explain the question, in the order they are removed */
const EXPLAINS = [/^\s*CONTEXTO:\s*(.+)$/im, /^\s*MOTIVO:\s*(.+)$/im, /^\s*EFEITOS:\s*(.+)$/im]

/**
 * A thread signals that it needs the user with a PERGUNTA: line per decision (each with an optional
 * OPCOES:; the option marked with * is the recommendation and comes first). Questions written as
 * free text are caught too. The first is the key of the card; the others go in `more`.
 */
export function extractQuestion(text: string): NonNullable<Thread['question']> | undefined {
  const [first, ...rest] = extractQuestions(text)
  return first && (rest.length ? { ...first, more: rest } : first)
}

/** The reply without the lines the question card replaces. Questions in free text stay. */
export function stripQuestion(text: string): string {
  if (!QUESTION.test(text)) return text
  return [...EXPLAINS, OPTIONS, QUESTION].reduce(dropLines, text).trim()
}

/** removes the matched lines with their line breaks, keeping the blank lines before them */
function dropLines(text: string, line: RegExp): string {
  return text.replace(new RegExp(`${line.source}\\n?`, `${line.flags}g`), (found) => /^\s*/.exec(found)![0])
}

/**
 * The question of a reply's card inside its thread. The latest reply of a waiting thread shows the
 * thread's own question, which may come from the summary or have been completed after the reply;
 * nothing shows while it is still being completed.
 */
export function cardQuestion(thread: Thread, message: Message): Thread['question'] {
  const found = extractQuestion(message.text)
  if (!isCurrentAsk(thread.messages, message)) return found
  if (thread.state === 'waiting' && thread.question) return thread.question.preparing ? undefined : thread.question
  return found ?? (thread.askClosed && { text: thread.askClosed.question })
}

/** true while the thread still waits on exactly this question */
export function canAnswer(thread: Thread | undefined, question: string): boolean {
  return thread?.state === 'waiting' && thread.question?.text === question
}

/**
 * An answer given on a question card (`answerTo`) after the question was already resolved,
 * on this card or the other one. A message typed in the composer has no `answerTo`.
 */
export function isStaleAnswer(thread: Thread | undefined, answerTo: string | undefined): boolean {
  return answerTo !== undefined && !canAnswer(thread, answerTo)
}

/**
 * true when no later reply of the thread replaced this one: an older card must stay closed
 * even if the thread asks the same words again.
 */
export function isCurrentAsk(messages: Message[], message: Message): boolean {
  return messages.findLast((m) => m.author === 'agent' && !m.plan)?.id === message.id
}

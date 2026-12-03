// How a question card words what it was given. The stored texts stay as they are: answering matches
// the raw question, and cards saved earlier still carry filler, which is filtered here.
import { OPEN_DECISION } from './apply-pending.ts'
import { NO_REASON } from './ask-context.ts'

const MAX_OBJECTIVE = 140
const LABEL = /^(?:problema|objetivo|pedido|tarefa|contexto)\s*:\s*/i
const WROTE = 'Antes de perguntar, escreveu:'

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** the first sentence of an objective, without its label or asides, never cut inside a word */
export function shortObjective(objective: string): string {
  let text = objective.replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1').trim()
  while (LABEL.test(text)) text = text.replace(LABEL, '')
  text = capital(text.split(/(?<=[.!?])\s+(?=["“']?\p{Lu})/u)[0])
  if (text.length <= MAX_OBJECTIVE) return text
  const head = text.slice(0, MAX_OBJECTIVE)
  const end = head.lastIndexOf(' ')
  return head.slice(0, end > 0 ? end : MAX_OBJECTIVE - 1).replace(/[\s,.;:–-]+$/, '') + '…'
}

/** the question as the card headlines it */
export const askHeadline = (question: string): string =>
  question.startsWith(OPEN_DECISION) ? capital(question.slice(OPEN_DECISION.length)) : question

/** the reason, only when the thread gave one */
export function shownWhy(why: string | undefined): string | undefined {
  const text = why?.trim()
  return text && text !== NO_REASON ? text : undefined
}

/** what the thread was doing, without the raw steps or repeated objective of older cards */
export function shownContext(context: string | undefined): string | undefined {
  if (!context || !/^(?:Últimos passos|Trabalhava no objetivo):/.test(context)) return context || undefined
  const wrote = context.indexOf(WROTE)
  return context.startsWith('Últimos') && wrote >= 0 ? context.slice(wrote) : undefined
}

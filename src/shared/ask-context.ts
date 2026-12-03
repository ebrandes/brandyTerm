// What makes a thread's question explain itself: the context lines it writes with the question,
// the check of what is missing and the fallback built by the app. Plain text rules: no model call.
import type { AskQuestion } from './ask-types.ts'
import { plainActivity } from './plain-activity.ts'
import type { Thread } from './types.ts'

const CONTEXT_LINE = /^\s*CONTEXTO:\s*(.+)$/i
const QUESTION_LINE = /^\s*PERGUNTA:/i
const MARKED_LINE = /^\s*(?:CONTEXTO|PERGUNTA|MOTIVO|OPCOES|EFEITOS|RESUMO|PENDENTE):/i
const LIST_LINE = /^\s*(?:[-*>]|\d+[.)])\s+/
const MAX_CONTEXT = 400

/** saved as the reason by earlier versions; kept only to recognise it on old cards */
export const NO_REASON = 'A thread não explicou o motivo. Ela parou e só continua depois da sua resposta.'

const cut = (text: string, max: number): string => (text.length > max ? text.slice(0, max - 1) + '…' : text)

/** the CONTEXTO: line that comes with the questions: the last one before the first of them */
export function contextOf(lines: string[]): string | undefined {
  const first = lines.findIndex((l) => QUESTION_LINE.test(l))
  const found = (part: string[]) => part.findLast((l) => CONTEXT_LINE.test(l))
  const line = found(lines.slice(0, Math.max(first, 0))) ?? found(lines)
  const value = line && CONTEXT_LINE.exec(line)![1].trim()
  return value ? cut(value, MAX_CONTEXT) : undefined
}

const questionsOf = ({ more = [], ...first }: NonNullable<Thread['question']>): AskQuestion[] => [first, ...more]

/** What the user would lack to decide, named as the lines the thread has to add. Empty: complete. */
export function missingParts(question: NonNullable<Thread['question']>): string[] {
  const missing: string[] = question.context ? [] : ['a linha CONTEXTO']
  questionsOf(question).forEach((q, i) => {
    const which = i ? ` da pergunta ${i + 1}` : ''
    if (!q.why) missing.push(`a linha MOTIVO${which}`)
    if (q.options?.length && q.effects?.length !== q.options.length) missing.push(`a linha EFEITOS (um efeito por opção)${which}`)
  })
  return missing
}

/** the last paragraph of plain sentences the thread wrote before asking */
function lead(reply: string): string {
  const lines = reply.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '').split('\n')
  const end = lines.findIndex((l) => QUESTION_LINE.test(l))
  const paragraphs = (end < 0 ? lines : lines.slice(0, end))
    .map((l) => (MARKED_LINE.test(l) || LIST_LINE.test(l) ? '' : l))
    .join('\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\*\*|__|`|^#+\s*/gm, '').replace(/\s+/g, ' ').trim())
  return paragraphs.findLast(Boolean) ?? ''
}

function activity(t: Thread): string | undefined {
  const doing = t.todos?.find((x) => x.status === 'in_progress')
  if (doing) return `Tarefa em andamento: ${doing.text}`
  const last = plainActivity(t.steps ?? [])
  if (last) return last
  const done = t.todos?.findLast((x) => x.status === 'completed')
  return done && `Última tarefa concluída: ${done.text}`
}

function builtContext(t: Thread, reply: string): string | undefined {
  const said = lead(reply)
  const parts = [activity(t)?.replace(/\.$/, ''), said && `Antes de perguntar, escreveu: ${said}`].filter(Boolean)
  return parts.length ? cut(parts.join('. '), MAX_CONTEXT) : undefined
}

/** Fills the context the thread left out with what the app knows. Reasons and effects are never made up. */
export function enrichQuestion(t: Thread, question: NonNullable<Thread['question']>, reply: string): NonNullable<Thread['question']> {
  const { preparing, more, ...first } = question
  return { ...first, context: first.context ?? builtContext(t, reply), ...(more ? { more } : {}) }
}

// What a thread's summary card says besides its sentence, read from the final answer (no model call).
import type { Summary, Thread } from '../shared/types.ts'

export interface AnswerParts {
  missing?: string
  needsYou?: string
}

const MAX_CHARS = 240
const NOTHING_RE = /^(nada|nenhum|nenhuma|não|n\/a|-)?[.!;]*$/i

/** the value of a "Label:" line, optionally a list item or bold; sub-items count when the line has none */
export function labelled(lines: string[], label: string): string | undefined {
  const head = new RegExp(`^\\s*(?:[-*]\\s+)?(?:\\*\\*)?${label}(?:\\*\\*)?\\s*:(?:\\*\\*(?=\\s|$))?`, 'i')
  const at = lines.findIndex((l) => head.test(l))
  if (at < 0) return undefined
  let value = lines[at].replace(head, '').trim()
  if (!value) {
    const items: string[] = []
    for (const line of lines.slice(at + 1)) {
      if (!/^\s+\S/.test(line)) break
      items.push(line.replace(/^\s*(?:[-*]\s+)?/, '').trim())
    }
    value = items.join('; ')
  }
  const plain = value.replace(/\*\*|`/g, '').trim()
  if (NOTHING_RE.test(plain)) return undefined
  return plain.length > MAX_CHARS ? `${plain.slice(0, MAX_CHARS - 1)}…` : plain
}

export function answerParts(text: string): AnswerParts {
  const lines = text.split('\n')
  const missing = labelled(lines, 'Falta')
  const needsYou = labelled(lines, 'Precisa de você')
  return { ...(missing && { missing }), ...(needsYou && { needsYou }) }
}

/** The card of a thread in a coordinator message; `text` is its one-sentence outcome. */
export function threadSummary(t: Thread, text: string): Summary {
  const card: Summary = { agent: t.agent, title: t.title, text, threadId: t.id }
  // a failed turn's last message is not an answer
  if (t.state === 'failed') return card
  const last = t.messages.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? ''
  const parts = answerParts(last)
  const pending = t.pending ?? parts.missing
  // once the user answered or approved, the action is no longer theirs to take
  const needsYou = t.askClosed ? undefined : parts.needsYou
  return { ...card, ...(pending && { pending }), ...(needsYou && { needsYou }) }
}

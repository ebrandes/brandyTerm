import type { Summary } from '../../shared/types.ts'

export interface SummaryLine {
  kind: 'needs-you' | 'pending'
  label: string
  text: string
}

const same = (a: string, b: string) => a.replace(/[.!;]+$/, '').toLowerCase() === b.replace(/[.!;]+$/, '').toLowerCase()

/** The lines under a summary card's sentence, the user's own action first. */
export function summaryLines({ pending, needsYou }: Summary): SummaryLine[] {
  const lines: SummaryLine[] = []
  if (needsYou) lines.push({ kind: 'needs-you', label: 'Precisa de você', text: needsYou })
  if (pending && !(needsYou && same(pending, needsYou))) lines.push({ kind: 'pending', label: 'Falta', text: pending })
  return lines
}

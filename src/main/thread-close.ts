import type { Thread } from '../shared/types.ts'
import type { Plan } from './coordinator.ts'
import { matchThread } from './thread-match.ts'

/** note set on threads the coordinator closed; thread-status reads it to say they can be reopened */
export const COORDINATOR_CLOSED_NOTE = 'Fechada pelo coordenador'

const eligible = (t: Thread): boolean => t.state === 'done' && !!t.pending && !t.retired

/**
 * Applies the coordinator's verdict on threads that ended with a pending question:
 * close marks them resolved (its text becomes the review), keep records why the user is needed.
 * Only done, pending, non-retired threads still on the turn the synthesis saw (`current`) qualify; titles of
 * other threads of the group are skipped silently. Returns notes for titles that matched nothing or are ambiguous.
 */
export function applyClosings(group: Thread[], plan: Pick<Plan, 'close' | 'keep'>, current: Thread[] = group): string[] {
  const notes: string[] = []
  const find = (title: string): Thread | undefined => {
    const m = matchThread(group, title, (t) => eligible(t) && current.includes(t))
    if ('thread' in m) return m.thread
    // a thread of the group that is just not eligible (ran again, resolved, closed above) is skipped silently
    if (m.error === 'missing' && 'thread' in matchThread(group, title, () => true)) return undefined
    notes.push(m.error === 'ambiguous' ? `Não consegui decidir a thread “${title}”: o título é ambíguo.` : `Não encontrei a thread pendente “${title}” para decidir.`)
    return undefined
  }
  for (const a of plan.close) {
    const t = find(a.threadTitle)
    if (!t) continue
    if (a.text.trim()) t.review = a.text.trim()
    t.pending = undefined
    t.resolved = true
    t.kept = undefined
    t.note = COORDINATOR_CLOSED_NOTE
  }
  for (const a of plan.keep) {
    const t = find(a.threadTitle)
    if (t) t.kept = a.text.trim() || 'O coordenador manteve aberta'
  }
  return notes
}

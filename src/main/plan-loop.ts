// A plan that goes back: the agent only sends the list as it is now, so the way back is read
// from the difference between two lists, and kept on the step.
import { stepName } from '../shared/media-kinds.ts'
import type { Todo } from '../shared/types.ts'

/**
 * `next` with a note on every step that left "completed". `stable`: the position is the step's
 * identity. The notes come from `prev` only: `next` may carry old copies of them.
 */
export function trackReopens(prev: Todo[], next: Todo[], stable: boolean): Todo[] {
  return next.map((item, i) => {
    const { again: _again, from: _from, why, ...step } = item
    const old = stable ? prev[i] : prev.find((x) => stepName(x) === stepName(item))
    if (!old) return step
    const reopened = old.status === 'completed' && step.status !== 'completed'
    const note: Partial<Todo> = reopened
      ? { again: (old.again ?? 0) + 1, from: prev.find((x) => x !== old && x.status === 'in_progress')?.text, why }
      : { again: old.again, ...(step.status === 'completed' ? {} : { from: old.from, why: old.why }) }
    return { ...step, ...Object.fromEntries(Object.entries(note).filter(([, v]) => v !== undefined)) }
  })
}

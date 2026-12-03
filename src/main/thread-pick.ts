// A `!model-effort` prefix typed (or written by the selector) in a thread's chat, taken when its message goes out.
import { pickInLine, waitingPick } from '../shared/model-choice.ts'
import { threadModel, threadPrefix, type ModelPick } from '../shared/model-prefix.ts'
import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Thread } from '../shared/types.ts'
import { inPlan } from './phases.ts'

/** the thread takes the choice; true when that ended its planning phase: the user said what runs from here */
function take(t: Thread, pick: ModelPick): boolean {
  const planning = inPlan(t)
  t.model = threadModel(pick)
  t.effort = pick.effort
  if (planning) t.plan!.done = true
  return planning
}

/** whether a turn running now already runs with this choice */
export const runsWith = (t: Thread, pick: ModelPick): boolean => !inPlan(t) && t.model === threadModel(pick) && t.effort === pick.effort

export interface Chosen {
  /** each message as its agent is told it, without the prefix */
  texts: string[]
  endedPlan: boolean
}

/** The messages going out to a thread in one turn: one choice holds for all, the latest. */
export function takeChoices(t: Thread, items: Pick<QueuedMessage, 'text' | 'byUser' | 'raw'>[]): Chosen {
  const read = items.map((q) => pickInLine(t.agent, q))
  const last = read.flatMap((r) => (r ? [r.pick] : [])).pop()
  return { texts: items.map((q, i) => read[i]?.text ?? q.text), endedPlan: !!last && take(t, last) }
}

/** A turn starting outside the planning phase takes the choice already waiting in line: the messages follow. */
export function takeWaiting(t: Thread): void {
  const pick = waitingPick(t.agent, t.queued)
  if (pick) take(t, pick)
}

/** why a message of a thread must not be accepted, if its prefix says so */
export function threadProblem(t: Thread, text: string, files: boolean): string | undefined {
  const r = threadPrefix(text, t.agent, files)
  return r.kind === 'error' ? r.message : undefined
}

// A `!model-effort` prefix typed (or written by the selector) in a thread's chat.
import { threadModel, threadPrefix } from '../shared/model-prefix.ts'
import type { Thread } from '../shared/types.ts'

/** Takes the choice into the thread, for its next turn on; `text` is what its agent is told. */
export function applyThreadPick(t: Thread | undefined, text: string, files: boolean): { text: string; error?: undefined } | { error: string; text?: undefined } {
  if (!t) return { text }
  const r = threadPrefix(text, t.agent, files)
  if (r.kind === 'error') return { error: r.message }
  if (r.kind === 'none') return { text }
  t.model = threadModel(r.pick)
  t.effort = r.pick.effort
  return { text: r.text }
}

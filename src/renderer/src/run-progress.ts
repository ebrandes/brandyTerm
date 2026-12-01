// What the chat's run panel shows, derived from the same thread fields as the overview card.
import type { Message, Thread, Todo } from '../../shared/types.ts'

/**
 * Index of the message the run panel follows, -1 for none. While running it is the last one, so
 * the panel is where the chat is scrolled to. Afterwards it stays under the last request or
 * plan: the plan is an agent message, and the answer comes after the actions that led to it.
 */
export function panelAnchor(messages: Message[], running: boolean): number {
  if (running) return messages.length - 1
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.author === 'user' || m.author === 'coordinator' || (m.author === 'agent' && m.plan)) return i
  }
  return -1
}

export function runProgress(t: Thread) {
  const running = t.state === 'running'
  // an approval waits for the user, and only the amber card says so
  const spinning = running && !t.approval
  const current = t.todos.find((x) => x.status === 'in_progress')?.text
  const latest = t.steps.at(-1) ?? (t.note === current ? undefined : t.note)
  return {
    running,
    spinning,
    planning: running && !!t.plan && !t.plan.done,
    done: t.todos.filter((x) => x.status === 'completed').length,
    total: t.todos.length,
    current,
    /** what is going on right now: the call still open, else the latest one or the note */
    now: spinning ? (t.tool?.label ?? latest) : undefined,
    tool: spinning ? t.tool : undefined,
    activityAt: spinning ? t.activityAt : undefined,
    todos: t.todos,
    /** only the latest actions are kept, so this is not a total */
    steps: t.steps
  }
}

const FROM_CHARS = 60

/** What the plan says under a step the work came back to; nothing once it is done again. */
export function loopNote(x: Todo): string | undefined {
  if (!x.again || x.status === 'completed') return undefined
  const from = x.from && x.from.length > FROM_CHARS ? `${x.from.slice(0, FROM_CHARS - 1)}…` : x.from
  return [x.again > 1 ? `retomada (${x.again}ª vez)` : 'retomada', from && `voltou de "${from}"`, x.why && `motivo: ${x.why}`].filter(Boolean).join(' · ')
}

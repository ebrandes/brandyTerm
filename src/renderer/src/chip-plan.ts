// The plan shown under a thread chip in the coordinator chat: the same steps the thread shows
// inside. Only a view: it reads the thread and changes nothing. Pure, apart from what is folded.
import type { Message, Thread, Todo } from '../../shared/types.ts'
import { runProgress } from './run-progress.ts'

export type PlanPhase = 'running' | 'waiting' | 'queued' | 'stopped' | 'finished'

export interface ChipStep {
  text: string
  status: Todo['status']
  /** spins only while the thread is really executing that step */
  icon: 'done' | 'spin' | 'idle'
  /** the work came back to this step and it is not done again yet */
  again: boolean
}

function phaseOf(t: Thread): PlanPhase {
  if (t.retired) return 'stopped'
  if (t.approval || t.state === 'waiting') return 'waiting'
  if (t.state === 'running' || t.state === 'queued') return t.state
  if (t.state === 'done') return t.pending ? 'waiting' : 'finished'
  return 'stopped'
}

/** null for a thread without a plan: it gets no sublevel */
export function chipPlan(t: Thread) {
  if (!t.todos.length) return null
  const { spinning, done, total, current, todos } = runProgress(t)
  const steps = todos.map((x): ChipStep => ({
    text: x.text,
    status: x.status,
    icon: x.status === 'completed' ? 'done' : x.status === 'in_progress' && spinning ? 'spin' : 'idle',
    // the field only exists once the plan records returns to earlier steps
    again: !!(x as Todo & { again?: number }).again && x.status !== 'completed'
  }))
  /** still going to move: starts unfolded. An ended run, even with something pending, starts folded */
  const live = !t.retired && (!!t.approval || t.state === 'running' || t.state === 'queued' || t.state === 'waiting')
  return { phase: phaseOf(t), live, done, total, current, steps, todos }
}

// what the user folded or unfolded, kept while the window is open: the chat unmounts on every switch
const chosen = new Map<string, boolean>()
const choiceKey = (threadId: string, live: boolean) => `${threadId}:${live ? 'live' : 'ended'}`

export function planOpen(threadId: string, live: boolean): boolean {
  return chosen.get(choiceKey(threadId, live)) ?? live
}

export function togglePlan(threadId: string, live: boolean): void {
  chosen.set(choiceKey(threadId, live), !planOpen(threadId, live))
}

// every message asks on every state push: the list keeps its identity while no message changes
const links = new WeakMap<Message[], Map<string, string>>()

/** thread id -> the last message showing its chip. The plan hangs there only, not under every mention */
export function latestLinks(messages: Message[]): Map<string, string> {
  let found = links.get(messages)
  if (!found) {
    found = new Map()
    for (const m of messages) {
      if (m.author === 'system') continue
      for (const id of m.threads ?? []) found.set(id, m.id)
    }
    links.set(messages, found)
  }
  return found
}

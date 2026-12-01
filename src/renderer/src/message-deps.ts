// What a chat message actually shows. A running thread replaces its project on every update;
// a message is drawn again only when something it reads has changed.
import { cardQuestion } from '../../shared/ask-question.ts'
import type { AgentId, Message, Project, Thread } from '../../shared/types.ts'
import { latestLinks } from './chip-plan.ts'

export interface MessageProps {
  m: Message
  agent?: AgentId
  thread?: Thread
  project: Project
  onOpenThread: (id: string) => void
}

/** Every value MessageView and its children read, narrowed to the parts of the project in use. */
export function messageDeps({ m, agent, thread, project, onOpenThread }: MessageProps): unknown[] {
  const deps: unknown[] = [m, agent, !!thread, onOpenThread, project.id, project.demo, project.path]
  const find = (id: string) => project.threads.find((t) => t.id === id)
  // thread chips show the live state of each linked thread
  for (const id of m.threads ?? []) deps.push(find(id))
  // in the coordinator chat, the plan hangs under the newest chip of the thread: a later mention takes it
  if (!thread) for (const id of m.threads ?? []) deps.push(latestLinks(project.messages).get(id) === m.id)
  // the files of a summary depend on the earlier summaries in the main chat
  for (const s of m.summaries ?? []) if (s.threadId) deps.push(project.messages, find(s.threadId)?.files)
  if (m.ask) deps.push(find(m.ask.threadId))
  // the question card inside the thread follows the thread's state and later replies
  if (thread && m.author === 'agent' && !m.plan && cardQuestion(thread, m)) deps.push(thread, find(thread.id))
  return deps
}

export function sameMessage(a: MessageProps, b: MessageProps): boolean {
  const x = messageDeps(a)
  const y = messageDeps(b)
  return x.length === y.length && x.every((v, i) => Object.is(v, y[i]))
}

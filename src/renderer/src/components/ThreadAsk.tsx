import type { Message, Project, Thread } from '../types'
import { cardQuestion, isCurrentAsk } from '../../../shared/ask-question.ts'
import { AskCard } from './AskCard'

/** The question card inside the thread itself, built from the reply that asked it. */
export function ThreadAsk({ project, thread, message }: { project: Project; thread: Thread; message: Message }) {
  const q = cardQuestion(thread, message)
  if (!q) return null
  const { text, preparing, ...rest } = q
  return (
    <AskCard
      project={project}
      ask={{ ...rest, threadId: thread.id, question: text, title: thread.title, objective: thread.objective }}
      stale={!isCurrentAsk(thread.messages, message)}
    />
  )
}

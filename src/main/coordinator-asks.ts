// The coordinator chat is for following summaries: a thread's question lives there only while it
// waits for an answer. The thread keeps its own record of both.
import { canAnswer } from '../shared/ask-question.ts'
import type { Project } from '../shared/types.ts'

/** Drops the question cards already resolved or replaced. Returns true when something left the chat. */
export function pruneAnsweredAsks(p: Project): boolean {
  const open = new Set<string>()
  const gone = new Set<string>()
  for (let i = p.messages.length - 1; i >= 0; i--) {
    const { id, ask } = p.messages[i]
    if (!ask) continue
    // newest first: of two cards for the same question, only the latest stays
    const pending = !open.has(ask.threadId) && canAnswer(p.threads.find((t) => t.id === ask.threadId), ask.question)
    if (pending) open.add(ask.threadId)
    else gone.add(id)
  }
  if (!gone.size) return false
  p.messages = p.messages.filter((m) => !gone.has(m.id))
  return true
}

/** the line older versions wrote in the coordinator chat after a decision taken in the apply queue */
const ECHO = /^Pendência da thread “.*” resolvida: /

/** For chats saved by older versions: the answered questions and their echoes do not come back. */
export function cleanSavedAsks(p: Project): void {
  pruneAnsweredAsks(p)
  p.messages = p.messages.filter((m) => !(m.author === 'system' && ECHO.test(m.text)))
}

import type { Attachment } from './types.ts'

/**
 * A message the user sent while the thread (or the coordinator) was busy. It is not part of
 * the chat yet: it becomes a chat message when it is delivered to the agent.
 */
export interface QueuedMessage {
  id: string
  text: string
  attachments?: Attachment[]
  time: string
  /** sent as typed (a slash command must start its own prompt) */
  raw?: boolean
  /** written by the user: in a thread, a `!model-effort` prefix of it is a choice, taken when it goes out */
  byUser?: boolean
  /** 'held': not sent, because the turn failed, was cancelled or asked a question, or the app closed; only the user sends it */
  state: 'queued' | 'held'
}

/** a queued message of a thread, or of the coordinator when there is no threadId */
export interface QueueRef {
  projectId: string
  threadId?: string
  id: string
}

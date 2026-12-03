import type { Message, Thread } from './types'

/** Changes when something new shows up in a conversation: a message, more text, a step, a request. */
export function conversationNews(messages: Message[], thread?: Thread): string {
  const last = messages.at(-1)
  return [messages.length, last?.id, last?.text.length, thread?.steps.length, thread?.steps.at(-1), thread?.approval?.id].join('|')
}

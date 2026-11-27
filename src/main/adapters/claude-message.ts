import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { Attachment } from '../../shared/types.ts'
import { attachmentText, claudeUserMessage } from '../attach-content.ts'

/** One user message for the Agent SDK, with its files. `priority: 'next'` is for a message sent mid-turn. */
export function sdkMessage(text: string, atts: Attachment[], extra: Pick<SDKUserMessage, 'uuid' | 'priority'>): SDKUserMessage {
  const m = JSON.parse(claudeUserMessage(text + attachmentText(atts), atts))
  return { type: 'user', message: m.message, parent_tool_use_id: null, ...extra } as SDKUserMessage
}

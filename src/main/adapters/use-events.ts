import { usageOf } from '../../shared/usage.ts'
import type { AgentEvent } from './types.ts'

/** The `use` events of one tool call. A connector call is counted by the hub, which sees whether it ran. */
export function useEvents(tool: string, input: unknown, id: string | undefined): AgentEvent[] {
  const liveOnly = tool === 'mcp__brandy__call_connector'
  return usageOf(tool, input).map((use) => ({ kind: 'use', use, id, ...(liveOnly ? { liveOnly } : {}) }))
}

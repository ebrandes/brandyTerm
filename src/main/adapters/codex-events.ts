// One `item` event of `codex exec --json` as BrandyTerm events.
import { filesFromCodex } from '../artifact-files.ts'
import { isBrowserTool } from '../connectors/browser-tools.ts'
import { callSignature } from './call-signature.ts'
import type { AgentEvent } from './types.ts'
import { useEvents } from './use-events.ts'
import { codexMedia } from './media-events.ts'

const CODEX_TOOLS = ['command_execution', 'file_change', 'mcp_tool_call', 'web_search']

/** the activity line of an MCP call: which connector or server, and which tool */
function mcpLabel(it: any): string {
  if (!it.tool) return 'mcp_tool_call'
  const args = it.arguments ?? {}
  if (it.server === 'brandy' && it.tool === 'call_connector' && args.name) return `MCP ${args.name} · ${args.tool ?? ''}`.trim().slice(0, 140)
  return `MCP ${it.server ?? '?'} · ${it.tool}`.slice(0, 140)
}

/** digest of what a finished item returned, for the items that say it */
function resultOf(it: any): { result?: string } {
  const parts = [it.aggregated_output, it.exit_code, it.result, it.error]
  return parts.every((x) => x === undefined) ? {} : { result: callSignature(...parts, it.status) }
}

/** `type` is item.started, item.updated or item.completed; returns the agent's message once complete. */
export function codexItem(type: string, it: any, onEvent: (e: AgentEvent) => void): string | undefined {
  const started = type === 'item.started'
  const completed = type === 'item.completed'
  if (completed) codexMedia(it, onEvent)
  if (it.type === 'todo_list' && Array.isArray(it.items)) {
    onEvent({
      kind: 'todos',
      items: it.items.map((x: any, i: number, all: any[]) => ({
        text: String(x.text ?? ''),
        status: x.completed ? 'completed' : all.findIndex((y: any) => !y.completed) === i ? 'in_progress' : 'pending'
      }))
    })
  } else if (it.type === 'agent_message' && it.text && completed) {
    return it.text
  } else if (it.type === 'command_execution' && started) {
    onEvent({ kind: 'activity', text: `$ ${String(it.command ?? '').slice(0, 140)}`, id: it.id, signature: callSignature(it.command) })
  } else if (it.type === 'file_change' || it.type === 'mcp_tool_call' || it.type === 'web_search') {
    // the browser's own steps come from main, which says what each one does
    if (started && !isBrowserTool(it.tool)) {
      const text = it.type === 'mcp_tool_call' ? mcpLabel(it) : it.type
      onEvent({ kind: 'activity', text, id: it.id, signature: callSignature({ ...it, id: undefined, status: undefined }) })
    }
    if (started && it.type === 'mcp_tool_call' && it.server && it.tool) {
      for (const e of useEvents(`mcp__${it.server}__${it.tool}`, it.arguments, it.id)) onEvent(e)
    }
    if (it.type === 'file_change' && completed) for (const f of filesFromCodex(it)) onEvent({ kind: 'file', ...f })
  }
  if (completed && CODEX_TOOLS.includes(it.type)) onEvent({ kind: 'tool-end', id: it.id, ...resultOf(it) })
  return undefined
}

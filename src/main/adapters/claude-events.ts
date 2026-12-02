import { fileFromTool } from '../artifact-files.ts'
import type { AgentEvent } from './types.ts'
import { claudeAuth } from './auth.ts'
import { skillLoads } from './skill-log.ts'
import { callSignature } from './call-signature.ts'
import { subagents, toolLabel } from './claude-subagents.ts'
import { hiddenScript } from './claude-script.ts'
import { useEvents } from './use-events.ts'
import { mediaEvents } from './media-events.ts'
import type { Todo } from '../../shared/types.ts'

/** Short one-line description of a tool call, for the thread's activity log and approval cards. */
export function describeTool(name: string, input: Record<string, unknown> | undefined): string {
  const arg = input?.file_path ?? input?.path ?? input?.pattern ?? input?.command ?? input?.url ?? ''
  return `${name} ${String(arg)}`.trim().slice(0, 140)
}

type Done = Extract<AgentEvent, { kind: 'done' }>

/** The model that carried the run: the costliest in `modelUsage` (small helper calls also show there). */
function mainModel(usage: Record<string, any> | undefined): string | undefined {
  return Object.entries(usage ?? {}).sort(([, a], [, b]) => (Number(b?.costUSD) || 0) - (Number(a?.costUSD) || 0))[0]?.[0]
}

/**
 * Turns Claude Code stream messages (the CLI's stream-json lines and the Agent SDK's
 * SDKMessage objects share the shape) into BrandyTerm AgentEvents. `handle` returns the
 * done event of a `result` message, so the caller decides how to finish the run.
 */
export function claudeStream(
  onEvent: (e: AgentEvent) => void,
  accountId: string,
  seed: Todo[] = [],
  /** cost already reported by this CLI process: `total_cost_usd` adds up over all its turns */
  spent: { usd: number } = { usd: 0 }
) {
  const turnCost = (total: unknown): number | undefined => {
    if (typeof total !== 'number') return undefined
    const cost = Math.max(0, total - spent.usd)
    spent.usd += cost
    return cost
  }
  const script = hiddenScript(onEvent)
  let lastText = ''
  let rejected = false
  let lastCall = ''
  // Write/Edit calls waiting for their result: a denied or failed call makes no card
  const pendingFiles = new Map<string, { path: string; op: 'write' | 'edit' }>()
  const skills = skillLoads()
  const media = mediaEvents(onEvent)
  const agents = subagents()
  // set while handling a message that came from inside a subagent
  let parent: string | undefined
  // Claude Code 2.1.x plans with TaskCreate/TaskUpdate; ids are sequential per session
  const tasks: Todo[] = seed.map((t) => ({ ...t }))
  const emitTasks = () => onEvent({ kind: 'todos', items: tasks.map((t) => ({ ...t })), stable: true })

  const toolUse = (b: any) => {
    skills.use(b)
    media.use(b)
    for (const e of useEvents(b.name, b.input, b.id)) onEvent(e)
    agents.use(b)
    // a subagent keeps its own task list: it must not replace the thread's steps
    if (parent && /^(TaskCreate|TaskUpdate|TaskList|TodoWrite)$/.test(b.name)) return
    if (b.name === 'TaskCreate' && typeof b.input?.subject === 'string') {
      tasks.push({ text: b.input.subject, status: 'pending' })
      emitTasks()
    } else if (b.name === 'TaskUpdate') {
      const t = tasks[Number(b.input?.taskId) - 1]
      const st = b.input?.status
      if (t && (st === 'pending' || st === 'in_progress' || st === 'completed')) {
        // the description sent while reopening a done task says why it came back
        if (t.status === 'completed' && st !== 'completed') {
          const why = typeof b.input.description === 'string' ? b.input.description.trim().slice(0, 140) : ''
          if (why) t.why = why
          else delete t.why
        } else if (st === 'completed') delete t.why
        t.status = st
      }
      if (t && typeof b.input?.subject === 'string') t.text = b.input.subject
      // an id this stream does not know must not replace the thread's steps with a partial list
      if (t) emitTasks()
    } else if (b.name === 'TaskList') {
      // read-only listing, nothing to show
    } else if (b.name === 'TodoWrite' && Array.isArray(b.input?.todos)) {
      onEvent({
        kind: 'todos',
        items: b.input.todos.map((t: any) => {
          const text = String(t.status === 'in_progress' && t.activeForm ? t.activeForm : t.content)
          const status = t.status === 'completed' || t.status === 'in_progress' ? t.status : 'pending'
          return { text, status, ...(text === String(t.content) ? {} : { key: String(t.content) }) }
        })
      })
    } else {
      const file = fileFromTool(b.name, b.input)
      if (file && b.id) pendingFiles.set(String(b.id), file)
      const id = b.id ? String(b.id) : undefined
      // the browser's own steps come from main (also the ones a script calls, which this stream never sees)
      if (!String(b.name).startsWith('mcp__brandy__browser_')) {
        const text = agents.prefix(parent) + toolLabel(b.name, b.input, describeTool)
        onEvent({ kind: 'activity', text, id, signature: callSignature(parent, b.name, b.input) })
      }
    }
  }

  return {
    get lastText() {
      return lastText
    },
    /** drops the text of a turn that was not ours */
    forget() {
      lastText = ''
    },
    get rejected() {
      return rejected
    },
    handle(ev: any): Done | undefined {
      parent = ev.parent_tool_use_id ?? undefined
      if (ev.session_id && (ev.type === 'system' || ev.type === 'result')) onEvent({ kind: 'session', sessionId: ev.session_id })
      if (ev.type === 'rate_limit_event' && ev.rate_limit_info) {
        if (ev.rate_limit_info.status === 'rejected') rejected = true
        claudeAuth().report(accountId, ev.rate_limit_info)
      } else if (ev.type === 'assistant') {
        // one model call can arrive as several messages (one per block) with the same usage
        const u = ev.message?.usage
        if (u && !parent && ev.message?.id !== lastCall) {
          lastCall = ev.message?.id ?? ''
          const used = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0)
          if (used > 0) onEvent({ kind: 'context', used })
        }
        for (const b of ev.message?.content ?? []) {
          if (b.type === 'tool_use') toolUse(b)
          else if (b.type === 'text' && b.text) {
            lastText = b.text
            media.said(b.text, !!parent)
          }
        }
      } else if (ev.type === 'user') {
        const blocks: any[] = Array.isArray(ev.message?.content) ? ev.message.content : []
        for (const b of blocks) {
          skills.result(b)
          const file = b?.type === 'tool_result' ? pendingFiles.get(String(b.tool_use_id)) : undefined
          if (!file) continue
          pendingFiles.delete(String(b.tool_use_id))
          if (!b.is_error) onEvent({ kind: 'file', ...file })
        }
        for (const b of blocks) {
          if (b?.type !== 'tool_result') continue
          media.result(b)
          const result = b.content === undefined ? {} : { result: callSignature(b.content, !!b.is_error) }
          onEvent({ kind: 'tool-end', id: b.tool_use_id ? String(b.tool_use_id) : undefined, ...result })
        }
      } else if (ev.type === 'result') {
        const windows = Object.values(ev.modelUsage ?? {}).map((m: any) => Number(m?.contextWindow) || 0)
        const limit = Math.max(0, ...windows)
        if (limit) onEvent({ kind: 'context', used: 0, limit })
        const u = ev.usage ?? {}
        onEvent({
          kind: 'usage',
          input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
          output: u.output_tokens ?? 0,
          cached: u.cache_read_input_tokens ?? 0,
          costUsd: turnCost(ev.total_cost_usd),
          model: mainModel(ev.modelUsage)
        })
        const ok = ev.subtype === 'success' && !ev.is_error
        const errors = Array.isArray(ev.errors) && ev.errors.length ? ev.errors.join('; ') : undefined
        return {
          kind: 'done',
          ok,
          text: typeof ev.result === 'string' && ev.result ? ev.result : lastText,
          structured: ev.structured_output,
          error: ok ? undefined : String(ev.result ?? errors ?? ev.subtype ?? 'erro desconhecido')
        }
      } else if (ev.type === 'tool_progress' && ev.tool_use_id) {
        const label = agents.prefix(parent) + String(ev.tool_name ?? 'ferramenta')
        onEvent({ kind: 'progress', id: String(ev.tool_use_id), label, elapsed: Number(ev.elapsed_time_seconds) || 0 })
      } else {
        // task_* messages stay anonymous: a background task reports after its call has ended
        if (ev.type === 'stream_event' && !parent) script(ev.event)
        onEvent({ kind: 'alive' })
      }
      return undefined
    }
  }
}

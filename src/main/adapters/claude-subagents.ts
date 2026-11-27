// Names the activity of subagents and Code Mode scripts, which carry no file or command to show.

type Input = Record<string, unknown> | undefined

const AGENT_TOOLS = new Set(['Agent', 'Task'])

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** Activity line of a tool call; `describe` words the tools that are not special here. */
export function toolLabel(name: string, input: Input, describe: (name: string, input: Input) => string): string {
  let head: string
  if (AGENT_TOOLS.has(name)) head = ['Agente', text(input?.subagent_type)].filter(Boolean).join(' ')
  else if (name === 'REPL') head = name
  else return describe(name, input)
  const about = text(input?.description)
  return (about ? `${head}: ${about}` : head).slice(0, 140)
}

/** Remembers the agent calls of a stream, to mark what each one's subagent does. */
export function subagents() {
  const names = new Map<string, string>()
  return {
    use(call: { id?: unknown; name?: unknown; input?: Input }): void {
      if (!call.id || !AGENT_TOOLS.has(String(call.name))) return
      const name = text(call.input?.subagent_type) || text(call.input?.description)
      if (name) names.set(String(call.id), name.slice(0, 40))
    },
    /** empty for the thread's own events (no `parent_tool_use_id`) */
    prefix(parentId: string | undefined): string {
      if (!parentId) return ''
      const name = names.get(parentId)
      return name ? `↳ ${name} · ` : '↳ '
    }
  }
}

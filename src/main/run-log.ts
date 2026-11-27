// One log line per thing that tells whether a run was working or stuck: start, tool calls with
// their duration, long silences and the end. Never the prompt, a result or an error message.
import type { AgentEvent } from './adapters/types.ts'
import { diagLog } from './diag-log.ts'

/** a stretch without any event from the agent worth recording */
const SILENCE_MS = 60_000

export function createRunLog(who: Record<string, string>, clock: () => number = Date.now, log: typeof diagLog = diagLog) {
  const started = clock()
  let last = started
  let ended = false
  const open = new Map<string, { label: string; at: number }>()
  const write = (msg: string, data: Record<string, unknown> = {}) => log('runs', 'info', msg, { ...who, ...data })

  const gap = (endedBy: string) => {
    const now = clock()
    if (now - last > SILENCE_MS) write('silence', { ms: now - last, endedBy, tool: [...open.values()].at(-1)?.label })
    last = now
  }
  const start = (id: string, label: string) => {
    if (open.has(id)) return
    open.set(id, { label: label.slice(0, 140), at: clock() })
    write('tool start', { id, label: label.slice(0, 140) })
  }
  const stop = (id: string | undefined) => {
    const tool = id ? open.get(id) : undefined
    if (!id || !tool) return
    open.delete(id)
    write('tool end', { id, label: tool.label, ms: clock() - tool.at })
  }

  write('run start')
  return {
    event(e: AgentEvent): void {
      if (ended) return
      gap(e.kind)
      if (e.kind === 'activity' && e.id) start(e.id, e.text)
      else if (e.kind === 'tool-end') stop(e.id)
      else if (e.kind === 'progress') {
        if (e.done) stop(e.id)
        else if (e.label !== undefined) start(e.id, e.label)
      }
    },
    end(ok: boolean): void {
      if (ended) return
      gap('end')
      ended = true
      write('run end', { ms: clock() - started, ok, openTools: open.size })
    }
  }
}

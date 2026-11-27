import type { Thread } from '../shared/types.ts'
import type { RunTool } from '../shared/run-activity.ts'

/** What the engine keeps about a run in progress and never saves. */
interface Live {
  /** when an event of this run last refreshed the UI */
  pushedAt: number
  /** tool calls still running, oldest first */
  open: Map<string, RunTool>
}

const live = new WeakMap<Thread, Live>()

export function liveRun(t: Thread): Live {
  let l = live.get(t)
  if (!l) live.set(t, (l = { pushedAt: 0, open: new Map() }))
  return l
}

/** the one shown is the latest still open: parallel calls and subagents stack */
const show = (t: Thread, l: Live): void => {
  t.tool = [...l.open.values()].at(-1)
}

export function openTool(t: Thread, id: string, label: string, since: number): void {
  const l = liveRun(t)
  if (l.open.has(id)) return
  l.open.set(id, { id, label: label.slice(0, 140), since: new Date(since).toISOString() })
  show(t, l)
}

export function closeTool(t: Thread, id: string | undefined): boolean {
  const l = liveRun(t)
  const had = !!id && l.open.delete(id)
  show(t, l)
  return had
}

export function clearTools(t: Thread): void {
  liveRun(t).open.clear()
  t.tool = undefined
}

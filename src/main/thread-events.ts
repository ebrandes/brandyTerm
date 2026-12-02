import type { Project, Thread } from '../shared/types.ts'
import type { AgentEvent } from './adapters/types.ts'
import { addThreadFile } from './artifact-files.ts'
import { findNewMedia } from './artifact-media.ts'
import { addCited, addImage, addScanned, stepOf } from './thread-media.ts'
import { trackReopens } from './plan-loop.ts'
import { clearTools, closeTool, countAction, countResult, liveRun, markProgress, openTool, pushStep } from './run-tools.ts'
import { clearUses, endUse, startUse } from './thread-usage.ts'

/** a context limit is not known before the first result; Claude's default window */
const DEFAULT_WINDOW = 200_000
/** while signals keep coming, the UI hears from the run at least this often */
const PUSH_EVERY_MS = 20_000

const shorten = (p: Project, text: string): string => {
  const root = (p.path ?? '').replace(/\\/g, '/')
  return root ? text.replace(/\\/g, '/').split(root).join('.') : text
}

/**
 * Applies a live event of a thread run (session, plan, activity) to the thread; true when the UI
 * must refresh: something visible changed, or the last refresh is old (heartbeats during a long
 * command change nothing else, and the card would read the silence as a stalled run).
 */
export function applyThreadEvent(p: Project, t: Thread, e: AgentEvent, now = new Date()): boolean {
  t.aliveAt = now.toISOString()
  const changed = apply(p, t, e, now)
  const run = liveRun(t)
  const heartbeat = e.kind === 'alive' || e.kind === 'progress' || e.kind === 'text'
  if (!changed && !(heartbeat && now.getTime() - run.pushedAt >= PUSH_EVERY_MS)) return false
  run.pushedAt = now.getTime()
  return true
}

/** The event itself; true when it changes something on screen. */
function apply(p: Project, t: Thread, e: AgentEvent, now: Date): boolean {
  const did = () => {
    t.activityAt = now.toISOString()
  }
  if (e.kind === 'alive') return false
  if (e.kind === 'text') {
    did()
    markProgress(t, now.getTime())
    return false
  }
  if (e.kind === 'tool-end') {
    did()
    closeTool(t, e.id)
    countResult(t, e.id, e.result, now.getTime())
    endUse(t, e.id)
    return true
  }
  if (e.kind === 'use') {
    did()
    return startUse(t, e.use, e.id, e.liveOnly)
  }
  if (e.kind === 'progress') {
    if (e.done) {
      if (!closeTool(t, e.id)) return false
    } else {
      // a bare heartbeat of a known call changes nothing; one with a name or a duration opens it
      if (liveRun(t).open.has(e.id) || (e.label === undefined && e.elapsed === undefined)) return false
      openTool(t, e.id, shorten(p, e.label ?? 'ferramenta'), now.getTime() - (e.elapsed ?? 0) * 1000)
    }
    did()
    return true
  }
  if (e.kind === 'context') {
    const used = e.used || t.context?.used || 0
    t.context = { used, limit: e.limit || t.context?.limit || DEFAULT_WINDOW }
    return true
  }
  if (e.kind === 'session') {
    t.sessionId = e.sessionId
    return false
  }
  if (e.kind === 'todos') {
    did()
    // a new turn clears the steps on screen: the session's task list still has the earlier one
    const items = trackReopens(t.todos.length ? t.todos : (t.tasks ?? []), e.items, !!e.stable)
    if (JSON.stringify(t.todos) !== JSON.stringify(items)) markProgress(t, now.getTime())
    t.todos = items
    if (t.agent === 'claude') t.tasks = items
    const cur = items.find((i) => i.status === 'in_progress')
    if (cur) t.note = cur.text
    return true
  }
  if (e.kind === 'done') {
    clearTools(t)
    clearUses(t)
    // media made by commands (ffmpeg, renders) never goes through Write/Edit
    if (!p.path || !t.runAt) return false
    return addScanned(t, p.path, findNewMedia(p.path, Date.parse(t.runAt)), now.toISOString(), stepOf(t))
  }
  if (e.kind === 'media') {
    // what a command or a tool printed counts only for files this run changed
    const since = e.from === 'tool' ? Date.parse(t.runAt ?? '') : undefined
    if (!p.path || Number.isNaN(since)) return false
    let changed = false
    for (const path of e.paths) changed = addCited(t, p.path, path, now.toISOString(), since) || changed
    return changed
  }
  if (e.kind === 'image') return addImage(p, t, e.mime, e.data, now.toISOString())
  if (e.kind === 'file') {
    did()
    if (!p.path) return false
    t.files = addThreadFile(t.files ?? [], p.path, e.path, e.op, now.toISOString(), stepOf(t))
    return true
  }
  if (e.kind === 'activity') {
    did()
    const short = shorten(p, e.text)
    if (e.id) openTool(t, e.id, short, now.getTime())
    pushStep(t, short)
    countAction(t, short, e.signature, e.id)
    if (!t.todos.some((i) => i.status === 'in_progress')) t.note = short
    t.updatedAt = now.toISOString()
    return true
  }
  return false
}

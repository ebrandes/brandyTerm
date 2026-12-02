import type { Thread } from '../shared/types.ts'
import type { RunTool } from '../shared/run-activity.ts'
import { CYCLE_WINDOW } from '../shared/thread-watch.ts'

/** What the engine keeps about a run in progress and never saves. */
interface Live {
  /** when an event of this run last refreshed the UI */
  pushedAt: number
  /** tool calls still running, oldest first */
  open: Map<string, RunTool>
  progress: Progress
}

/** What the watcher reads: how long since the run last got somewhere, and what it does meanwhile. */
export interface Progress {
  /** last text or plan change; 0 before the first */
  progressAt: number
  /** actions since then */
  actions: number
  /** the latest of them, oldest first, up to CYCLE_WINDOW */
  recent: { signature: string; label: string }[]
  /** the last action, and how many times in a row it came */
  last: string
  lastCall: string
  repeats: number
  /** the signature of each call still waiting for its result, by id */
  calls: Map<string, string>
  /** what each recent signature returned last time */
  results: Map<string, string>
}

const noProgress = (at: number): Progress => ({ progressAt: at, actions: 0, recent: [], last: '', lastCall: '', repeats: 0, calls: new Map(), results: new Map() })

/** signatures whose last result is remembered */
const MAX_RESULTS = 50

/** steps kept on the thread; `stepCount` says how many there were */
export const MAX_STEPS = 60

const live = new WeakMap<Thread, Live>()

export function liveRun(t: Thread): Live {
  let l = live.get(t)
  if (!l) live.set(t, (l = { pushedAt: 0, open: new Map(), progress: noProgress(0) }))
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

export const runProgressOf = (t: Thread): Progress => liveRun(t).progress

/** A new turn starts counting from zero. */
export function resetProgress(t: Thread, at: number): void {
  liveRun(t).progress = noProgress(at)
}

export function markProgress(t: Thread, at: number): void {
  const p = liveRun(t).progress
  p.progressAt = at
  p.actions = 0
  p.recent = []
}

/** `signature` tells calls apart when their labels are the same */
export function countAction(t: Thread, label: string, signature = label, id?: string): void {
  const p = liveRun(t).progress
  if (id) p.calls.set(id, signature)
  p.actions++
  p.recent.push({ signature, label })
  if (p.recent.length > CYCLE_WINDOW) p.recent.shift()
  p.repeats = signature === p.lastCall ? p.repeats + 1 : 1
  p.lastCall = signature
  p.last = label
}

/**
 * What a call returned. The same call answering something new (a poll of a render, say) is
 * progress, not a repetition: only same call with same result keeps counting toward a loop.
 */
export function countResult(t: Thread, id: string | undefined, result: string | undefined, at: number): void {
  const p = liveRun(t).progress
  const signature = id ? p.calls.get(id) : undefined
  if (!id || signature === undefined) return
  p.calls.delete(id)
  if (result === undefined) return
  const before = p.results.get(signature)
  // newest last, so the cap drops the signature unused the longest
  p.results.delete(signature)
  p.results.set(signature, result)
  if (p.results.size > MAX_RESULTS) p.results.delete(p.results.keys().next().value!)
  if (before === undefined || before === result) return
  if (signature === p.lastCall) p.repeats = 1
  markProgress(t, at)
}

/** How many of the latest actions are known and which different calls they are, by label. */
export function varietyOf(p: Progress): { recent: number; distinct: string[] } {
  return { recent: p.recent.length, distinct: [...new Map(p.recent.map((a) => [a.signature, a.label])).values()] }
}

export function pushStep(t: Thread, text: string): void {
  t.stepCount = Math.max(t.stepCount ?? 0, t.steps.length) + 1
  t.steps.push(text)
  if (t.steps.length > MAX_STEPS) t.steps.shift()
}

export function clearTools(t: Thread): void {
  liveRun(t).open.clear()
  t.tool = undefined
}

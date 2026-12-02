import type { AgentEvent } from './types.ts'

type Done = Extract<AgentEvent, { kind: 'done' }>

/** the tasks are gone and the CLI opened no turn about it within this long */
export const BG_IDLE_MS = 20_000

/**
 * True for a `result` that does not answer anything sent in this run: resuming a session that was
 * closed with a background task, the CLI first writes an empty result about that old notice.
 * Only meaningful until the first result of our own.
 */
export function foreignResult(ev: { user_message_uuids?: string[]; origin?: { kind?: string } }, sent: Set<string>): boolean {
  const read = ev.user_message_uuids
  if (read?.length) return !read.some((id) => sent.has(id))
  return ev.origin?.kind === 'task-notification'
}

/**
 * Holds the end of a run while a background task (command, subagent) is still going. With the
 * session open, the CLI starts a turn of its own when the task ends, with its own result; closing
 * at the first one kills the task and the agent never comes back. No polling: the CLI reports.
 */
export function claudeBackground(o: {
  onEvent: (e: AgentEvent) => void
  /** ends a held run from outside a result (time is up, or released) */
  end: (done: Done) => void
  /** how long this answer may wait, in ms (0: not at all); missing: the run never waits */
  hold?: (text: string) => number
}) {
  const live = new Map<string, string>()
  /** every description seen, for the CLIs without `background_tasks_changed` */
  const names = new Map<string, string>()
  const shown = new Set<string>()
  let level = false
  let held: Done | undefined
  /** between a held result and the turn that follows it */
  let waiting = false
  let cap: ReturnType<typeof setTimeout> | undefined
  let idle: ReturnType<typeof setTimeout> | undefined

  const timer = (ms: number, fn: () => void) => {
    const t = setTimeout(fn, ms)
    t.unref?.()
    return t
  }
  const stopClocks = () => {
    clearTimeout(cap)
    clearTimeout(idle)
    cap = idle = undefined
  }
  const hide = (gone: (id: string) => boolean) => {
    for (const id of shown) {
      if (!gone(id)) continue
      shown.delete(id)
      o.onEvent({ kind: 'progress', id: `bg:${id}`, done: true })
    }
  }
  const show = () => {
    hide((id) => !live.has(id))
    if (!held) return
    for (const [id, name] of live) {
      if (shown.has(id)) continue
      shown.add(id)
      o.onEvent({ kind: 'progress', id: `bg:${id}`, label: `em segundo plano: ${name}` })
    }
  }
  const withTasks = (done: Done): Done => (live.size ? { ...done, background: [...live.values()] } : done)
  const abandon = (): Done | undefined => {
    if (!held) return undefined
    const done = withTasks(held)
    held = undefined
    waiting = false
    stopClocks()
    return done
  }
  const release = () => {
    const done = abandon()
    if (done) o.end(done)
  }
  const watchIdle = () => {
    clearTimeout(idle)
    idle = waiting && !live.size ? timer(BG_IDLE_MS, release) : undefined
  }

  /** follows the set of live tasks; false for a system event that says nothing about it */
  const track = (ev: any): boolean => {
    if (ev.subtype === 'background_tasks_changed') {
      level = true
      live.clear()
      for (const t of ev.tasks ?? []) if (!t.ambient) live.set(String(t.task_id), String(t.description ?? t.task_id))
      return true
    }
    const id = String(ev.task_id ?? '')
    if (ev.subtype === 'task_started') {
      names.set(id, String(ev.description ?? id))
      if (!level && ev.is_backgrounded && !ev.ambient) live.set(id, names.get(id)!)
    } else if (level) return false
    else if (ev.subtype === 'task_updated') {
      if (ev.patch?.is_backgrounded) live.set(id, names.get(id) ?? id)
      if (['completed', 'failed', 'killed'].includes(ev.patch?.status)) live.delete(id)
    } else if (ev.subtype === 'task_notification') live.delete(id)
    else return false
    return true
  }

  return {
    observe(ev: any): void {
      if (ev?.type === 'system' && ev.subtype !== 'init') {
        if (!track(ev)) return
        show()
        watchIdle()
      } else if (waiting && (ev?.type === 'system' || (ev?.type === 'assistant' && !ev.parent_tool_use_id))) {
        // a new turn: its result decides, however long it takes (the watcher still looks after it)
        waiting = false
        stopClocks()
      }
    },
    /** a turn's result: the run's end, or undefined while background work keeps it open */
    result(done: Done): Done | undefined {
      const answer = done.ok && !done.text.trim() && held ? { ...done, text: held.text } : done
      stopClocks()
      waiting = false
      const ms = done.ok && live.size && o.hold ? o.hold(answer.text) : 0
      if (ms > 0) {
        held = answer
        waiting = true
        show()
        cap = timer(ms, release)
        return undefined
      }
      held = undefined
      hide(() => true)
      return done.ok && o.hold ? withTasks(answer) : answer
    },
    held: () => waiting,
    /** ends a held run now */
    release,
    /** the held answer, for a session that ended by itself; nothing fires afterwards */
    abandon,
    dispose(): void {
      held = undefined
      waiting = false
      stopClocks()
    }
  }
}

// What a run is using right now (t.using, for the live badges) and the thread's history (t.used).
// Two sources report connector calls: the agent's stream, which only lights the badge, and the
// connector hub, which sees every call that really ran and is the one that counts.
import type { Thread } from '../shared/types.ts'
import { bumpUsage, usageKey, type UsageRef } from '../shared/usage.ts'

interface Open {
  id: string
  use: UsageRef
  fromHub?: boolean
}
interface Live {
  open: Open[]
  /** calls already counted: an agent may report the same one twice */
  seen: Set<string>
}

const live = new WeakMap<Thread, Live>()
let hubCalls = 0

function liveUses(t: Thread): Live {
  let l = live.get(t)
  if (!l) live.set(t, (l = { open: [], seen: new Set() }))
  return l
}

/** one badge per thing in use; the hub's spelling of a name wins over the model's */
function show(t: Thread, l: Live): void {
  const byKey = new Map<string, UsageRef>()
  for (const o of l.open) if (o.fromHub || !byKey.has(usageKey(o.use))) byKey.set(usageKey(o.use), o.use)
  t.using = byKey.size ? [...byKey.values()] : undefined
}

/** `liveOnly`: lights the badge without counting. True when something on screen may change. */
export function startUse(t: Thread, use: UsageRef, id: string | undefined, liveOnly = false): boolean {
  const l = liveUses(t)
  const call = `${id ?? ++hubCalls}:${usageKey(use)}`
  if (id && l.seen.has(call)) return false
  l.seen.add(call)
  if (!liveOnly) t.used = bumpUsage(t.used, use)
  // without an id nothing would ever close it: it stays until the run ends
  l.open.push({ id: id ?? '', use })
  show(t, l)
  return true
}

/** A tool call ended. A skill and its plugin stay lit: their instructions hold until the run ends. */
export function endUse(t: Thread, id: string | undefined): boolean {
  const l = liveUses(t)
  const before = l.open.length
  if (id) l.open = l.open.filter((o) => o.id !== id || o.use.kind !== 'mcp')
  show(t, l)
  return l.open.length !== before
}

/** A connector call the hub is about to run: counted here. Returns what to call when it ends. */
export function hubUse(t: Thread, connector: string): () => void {
  const l = liveUses(t)
  const use: UsageRef = { kind: 'mcp', name: connector }
  const entry: Open = { id: `hub-${++hubCalls}`, use, fromHub: true }
  t.used = bumpUsage(t.used, use)
  l.open.push(entry)
  show(t, l)
  return () => {
    l.open = l.open.filter((o) => o !== entry)
    // a run that ended meanwhile has its own, newer state
    if (live.get(t) === l) show(t, l)
  }
}

export function clearUses(t: Thread): void {
  live.delete(t)
  t.using = undefined
}

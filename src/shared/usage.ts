// What a thread is using, told from the agent's tool calls: connectors (MCP), skills and plugins.
// Pure: the main process counts with it and the badges are written with it.

export type UsageKind = 'mcp' | 'skill' | 'plugin'
export interface UsageRef {
  kind: UsageKind
  name: string
}
export interface UsageCount extends UsageRef {
  count: number
}

const NAME_MAX = 60
/** a thread keeps this many different things in its history */
const HISTORY_MAX = 50
/** the plugins BrandyTerm wraps around the user's and the project's own skills: not something to show */
const WRAPPERS = /^(pessoal|projeto-[0-9a-f]+)$/

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, NAME_MAX) : '')
const refs = (kind: UsageKind, name: string): UsageRef[] => (name ? [{ kind, name }] : [])

/** What one tool call uses; empty for ordinary tools and for the gateway's own. */
export function usageOf(toolName: string, input: unknown): UsageRef[] {
  const args = (input ?? {}) as Record<string, unknown>
  if (toolName === 'Skill') {
    const full = clean(args.skill)
    const at = full.indexOf(':')
    if (at < 0) return refs('skill', full)
    const plugin = full.slice(0, at)
    return [...refs('skill', full.slice(at + 1)), ...(WRAPPERS.test(plugin) ? [] : refs('plugin', plugin))]
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(toolName)
  if (!mcp) return []
  if (mcp[1] !== 'brandy') return refs('mcp', clean(mcp[1]))
  return mcp[2] === 'call_connector' ? refs('mcp', clean(args.name)) : []
}

export const usageKey = (u: UsageRef): string => `${u.kind}:${u.name.toLowerCase()}`

/** "MCP Google Ads", "skill systematic-debugging", "plugin superpowers" */
export const usageLabel = (u: UsageRef): string => `${u.kind === 'mcp' ? 'MCP' : u.kind} ${u.name}`

export function bumpUsage(list: UsageCount[] | undefined, use: UsageRef): UsageCount[] {
  const key = usageKey(use)
  const all = list ?? []
  if (all.some((u) => usageKey(u) === key)) return all.map((u) => (usageKey(u) === key ? { ...u, count: u.count + 1 } : u))
  return all.length >= HISTORY_MAX ? all : [...all, { kind: use.kind, name: use.name, count: 1 }]
}

export const byCount = (list: UsageCount[] | undefined): UsageCount[] => [...(list ?? [])].sort((a, b) => b.count - a.count)

/** "MCP Google Ads ×12 · skill systematic-debugging ×1" */
export const usageSummary = (list: UsageCount[] | undefined): string =>
  byCount(list)
    .map((u) => `${usageLabel(u)} ×${u.count}`)
    .join(' · ')

export interface UsageChip {
  key: string
  text: string
  live: boolean
}

/** The badges of a thread: what is running first, then the history by count; `rest` is what didn't fit. */
export function usageChips(used: UsageCount[] | undefined, using: UsageRef[] | undefined, max = Infinity): { chips: UsageChip[]; rest: string[] } {
  const counts = new Map(byCount(used).map((u) => [usageKey(u), u]))
  const all: UsageChip[] = []
  for (const u of using ?? []) {
    const key = usageKey(u)
    if (all.some((c) => c.key === key)) continue
    const seen = counts.get(key)
    counts.delete(key)
    all.push({ key, text: `usando ${usageLabel(seen ?? u)}${seen && seen.count > 1 ? ` ×${seen.count}` : ''}`, live: true })
  }
  for (const [key, u] of counts) all.push({ key, text: `${usageLabel(u)} ×${u.count}`, live: false })
  return { chips: all.slice(0, max), rest: all.slice(max).map((c) => c.text) }
}

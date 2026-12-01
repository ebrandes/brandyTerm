import type { AgentId, Project } from '../shared/types.ts'
import type { Engine } from './engine.ts'
import { ADAPTERS } from './adapters/index.ts'
import { addUsage, runOnce } from './run.ts'
import { CONSOLIDATE_SCHEMA, MEMORY_LIMIT, MEMORY_TARGET, addNotes, consolidatePrompt, readMemory, stableBlock, writeMemory, type MemoryNote } from './memory.ts'

import { coordinatorLimit, shouldCompact } from '../shared/context-limit.ts'

export { AUTOCOMPACT, coordinatorAutocompact, coordinatorContext } from '../shared/context-limit.ts'

/** the coordinator starts a new session after this many calls; the memory file carries what matters */
export const SESSION_TURNS = 20

/** what each project's coordinator session holds; in memory only, so a restart starts new sessions */
const held = new Map<string, { sessionId: string; stable?: string }>()

/** After a call: the current session was opened (or continued) with the rules. */
export function knowSession(p: Project): void {
  const sessionId = p.coordinator.sessionId
  if (sessionId && held.get(p.id)?.sessionId !== sessionId) held.set(p.id, { sessionId })
}

/** Before a call: whether the session lacks the memory's stable part as it is now. */
export function stableChanged(p: Project, root: string): boolean {
  const entry = held.get(p.id)
  return !entry || entry.sessionId !== p.coordinator.sessionId || entry.stable !== stableBlock(root)
}

/** After a call that worked: the session holds this stable part (the one read before the call). */
export function holdStable(p: Project, stable: string): void {
  const entry = held.get(p.id)
  if (entry && entry.sessionId === p.coordinator.sessionId) entry.stable = stable
}

/** After /compact: the summary may have dropped the memory, so it goes again; the session may have a new id. */
export function compacted(p: Project, before?: string): void {
  if (before && held.get(p.id)?.sessionId === before) held.set(p.id, { sessionId: p.coordinator.sessionId! })
}

/**
 * Before a coordinator call: true when the session was restarted (the prompt then adds the recent chat
 * and the project memory). Past the context rule (`shouldCompact`) the old session is never resumed,
 * so the coordinator stays under `coordinatorContextLimit`.
 */
export function rotateSession(p: Project, agent?: AgentId): boolean {
  const c = p.coordinator
  // another agent, or a session this run of the app did not open (it may lack the rules in its system prompt)
  if (c.sessionId && ((agent && c.agent && agent !== c.agent) || held.get(p.id)?.sessionId !== c.sessionId)) resetSession(p)
  c.turns = (c.turns ?? 0) + 1
  const limit = coordinatorLimit(c.context?.limit)
  if (c.sessionId && (c.turns > SESSION_TURNS || shouldCompact(c.context?.used, limit))) {
    resetSession(p)
    c.turns = 1
  }
  if (c.context) c.context = { used: c.sessionId ? c.context.used : 0, limit }
  return !c.sessionId
}

/**
 * Drops the coordinator's session: the next call starts a new one, exactly like the rotation above
 * (the prompt then carries the project memory and the recent chat). Used by "Limpar contexto".
 * The memory file, the threads and the visible chat are not touched.
 */
export function resetSession(p: Project): void {
  held.delete(p.id)
  const c = p.coordinator
  c.sessionId = undefined
  c.turns = 0
  if (c.context) c.context = { used: 0, limit: coordinatorLimit(c.context.limit) }
}

/** Saves the coordinator's notes; over the budget, a one-off call rewrites the memory compactly. */
export function remember(engine: Engine, p: Project, notes: MemoryNote[]): void {
  if (!p.path || !notes.length) return
  let size: number
  try {
    size = addNotes(p.path, notes)
  } catch (e) {
    return engine.fail(p, `Não consegui gravar a memória do projeto: ${(e as Error).message}`)
  }
  if (size > MEMORY_LIMIT) void consolidate(engine, p)
}

const busy = new Set<string>()

async function consolidate(engine: Engine, p: Project): Promise<void> {
  const root = p.path
  const agent = p.coordinator.agent
  if (!root || !agent || busy.has(p.id)) return
  busy.add(p.id)
  try {
    const text = readMemory(root)
    // no session: the rewrite must not land in the coordinator's conversation
    const { result } = runOnce(ADAPTERS[agent], { cwd: root, prompt: consolidatePrompt(text), tools: 'none', effort: 'low', schema: CONSOLIDATE_SCHEMA, tag: { kind: 'memory', projectId: p.id } })
    const r = await result
    addUsage(p.coordinator.usage, r.usage)
    const out = (r.done?.structured as { memory?: unknown } | undefined)?.memory
    // a rewrite that lost most of the content, or did not shrink, is dropped
    const ok = typeof out === 'string' && out.includes('## ') && out.length < text.length && out.length > MEMORY_TARGET / 4
    // notes added while the rewrite ran would be lost: skip, the next note triggers it again
    if (ok && readMemory(root) === text) writeMemory(root, out)
  } finally {
    busy.delete(p.id)
    engine.touch()
  }
}

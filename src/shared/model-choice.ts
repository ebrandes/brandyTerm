// What the model selector offers, and how a choice becomes the `!model-effort` prefix. Pure.
import type { QueuedMessage } from './queued-message.ts'
import type { AgentId, Effort } from './types.ts'
import { MODEL_FAMILIES, messageModelLabel, prefixOf, threadPrefix, toPick, type ModelFamily, type ModelPick } from './model-prefix.ts'

export const familiesOf = (agent: AgentId): readonly ModelFamily[] => MODEL_FAMILIES.filter((f) => f.agent === agent)

const familyOf = (name: string): ModelFamily | undefined => MODEL_FAMILIES.find((f) => f.family === name)

export const effortsOf = (family: string): readonly Effort[] => familyOf(family)?.efforts ?? []

/** an effort the family does not take becomes its highest */
export function pickOf(family: string, effort: Effort): ModelPick | undefined {
  const f = familyOf(family)
  return f && toPick(f, f.efforts.includes(effort) ? effort : f.efforts[f.efforts.length - 1])
}

export const sameChoice = (a: ModelPick | undefined, b: ModelPick | undefined): boolean => a?.family === b?.family && a?.effort === b?.effort

/**
 * The selector only writes the prefix, so main reads one thing. A command or a shortcut typed by
 * hand (`/…`, `!…`) goes out as typed: what was typed wins.
 */
export function applyChoice(text: string, pick: ModelPick | undefined, files: boolean): string {
  if (!pick || /^\s*[/!]/.test(text) || (!text.trim() && !files)) return text
  return `${prefixOf(pick)}${text}`
}

/** the choice a thread runs with; none when its model is not one of the list */
export function choiceOfThread(t: { agent: AgentId; model?: string; effort: Effort }): ModelPick | undefined {
  for (const f of familiesOf(t.agent)) {
    if (f.effortInId) {
      const effort = f.efforts.find((e) => t.model === `${f.id}-${e}`)
      if (effort) return toPick(f, effort)
    } else if (f.id ? t.model === f.family || t.model === f.id : true) return pickOf(f.family, t.effort)
  }
  return undefined
}

/** the choice a message in a thread's line carries, if the user wrote one */
export function pickInLine(agent: AgentId, item: Pick<QueuedMessage, 'text' | 'byUser' | 'raw'>): { pick: ModelPick; text: string } | undefined {
  if (!item.byUser || item.raw) return undefined
  // its message was accepted whole, so a prefix alone had files with it
  const r = threadPrefix(item.text, agent, true)
  return r.kind === 'pick' ? r : undefined
}

/** the choice a thread is going to take from what waits to go out: the latest one */
export function waitingPick(agent: AgentId, queued: QueuedMessage[] | undefined): ModelPick | undefined {
  return queued?.flatMap((q) => (q.state === 'queued' ? pickInLine(agent, q)?.pick ?? [] : [])).pop()
}

export function choiceLabel(pick: ModelPick | undefined, coordinator?: AgentId): string {
  if (!pick) return 'Automático'
  return messageModelLabel({ label: pick.label, effort: pick.effort, ...(coordinator && pick.agent !== coordinator ? { threadsOnly: true } : {}) })
}

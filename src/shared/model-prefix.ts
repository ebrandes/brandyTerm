// The `!<model>-<effort>` prefix of a message, e.g. `!fable-high`. Pure: used by main and renderer.
import type { AgentId, Effort } from './types.ts'

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

export interface ModelFamily {
  /** what is typed after `!` */
  family: string
  agent: AgentId
  /** the family's latest version; none: the CLI's own default model runs */
  id?: string
  label: string
  efforts: readonly Effort[]
}

/** The one list of families and their latest versions: update the version here. */
export const MODEL_FAMILIES: readonly ModelFamily[] = [
  { family: 'fable', agent: 'claude', id: 'claude-fable-5-2', label: 'Fable 5.2', efforts: EFFORTS },
  { family: 'opus', agent: 'claude', id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: EFFORTS },
  { family: 'sonnet', agent: 'claude', id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', efforts: EFFORTS },
  { family: 'haiku', agent: 'claude', id: 'claude-haiku-5-5', label: 'Haiku 5.5', efforts: EFFORTS },
  { family: 'codex', agent: 'codex', label: 'Codex', efforts: EFFORTS }
]

const AGENT: Record<AgentId, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
const EFFORT_WORD: Record<Effort, string> = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'extra alto', max: 'máximo' }

export interface ModelPick {
  family: string
  agent: AgentId
  id?: string
  label: string
  effort: Effort
}

/** what a chat bubble shows of the choice made for that message */
export interface MessageModel {
  label: string
  effort: Effort
  /** the coordinator is another agent: only the threads it opens take the choice */
  threadsOnly?: boolean
}

export type ModelPrefix = { kind: 'none' } | { kind: 'pick'; pick: ModelPick; text: string } | { kind: 'error'; message: string }

const PREFIX = /^\s*!([a-z]\S*)-([^\s-]*)(?=\s|$)\s*/i

const error = (message: string): ModelPrefix => ({ kind: 'error', message })

/** `files`: attachments go with the text, so a prefix alone is still a message. */
export function parseModelPrefix(text: string, files = false): ModelPrefix {
  const m = PREFIX.exec(text)
  if (!m) return { kind: 'none' }
  const name = m[1].toLowerCase()
  const level = m[2].toLowerCase()
  const f = MODEL_FAMILIES.find((x) => x.family === name)
  if (!f) {
    const known = MODEL_FAMILIES.map((x) => `!${x.family}`).join(', ')
    return error(`Modelo desconhecido "${name}". Use: ${known} (ex.: !fable-high).`)
  }
  const effort = f.efforts.find((e) => e === level)
  if (!effort) return error(`O esforço "${level}" não vale para ${f.label}. Use: ${f.efforts.join(', ')}.`)
  const rest = text.slice(m[0].length)
  if (!rest.trim() && !files) return error('Escreva a mensagem depois do prefixo.')
  const pick: ModelPick = { family: f.family, agent: f.agent, ...(f.id ? { id: f.id } : {}), label: f.label, effort }
  return { kind: 'pick', pick, text: rest }
}

/** The general chat runs one agent: a prefix of another is an error there. */
export function generalPrefix(text: string, agent: AgentId): ModelPrefix {
  const r = parseModelPrefix(text)
  if (r.kind !== 'pick' || r.pick.agent === agent) return r
  return error(`O chat geral está com ${AGENT[agent]}: o prefixo !${r.pick.family}-${r.pick.effort} é do ${AGENT[r.pick.agent]}. Troque o agente ou o prefixo.`)
}

/** the model name a run or a thread keeps: the family, or nothing when the family has no versions */
export const threadModel = (pick: ModelPick): string | undefined => (pick.id ? pick.family : undefined)

/** the prefix written back, for a message passed on to another chat */
export const prefixOf = (pick: ModelPick): string => `!${pick.family}-${pick.effort} `

/** A family name becomes its latest version; any other model name stays. Only at the agent's edge. */
export function resolveModel(name: string | undefined): string | undefined {
  return MODEL_FAMILIES.find((f) => f.family === name)?.id ?? name
}

export const messageModelLabel = (m: MessageModel): string => `${m.threadsOnly ? 'threads: ' : ''}${m.label} · ${EFFORT_WORD[m.effort]}`

/**
 * A request waiting for a folder keeps the prefix it was typed with. `asked`: its words alone;
 * `tag`: what is passed on takes this message's choice, or the waiting request its own.
 */
export function carry(waiting: string | undefined, pick?: ModelPick): { asked: string | undefined; tag(text: string): string } {
  const r = parseModelPrefix(waiting ?? '')
  const asked = r.kind === 'pick' ? r.text : waiting
  const own = r.kind === 'pick' ? prefixOf(r.pick) : ''
  return { asked, tag: (text) => (text ? `${pick ? prefixOf(pick) : text === asked ? own : ''}${text}` : text) }
}

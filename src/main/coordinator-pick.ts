// What a `!<model>-<effort>` prefix means for the messages sent to a project's coordinator.
import type { AgentId } from '../shared/types.ts'
import { parseModelPrefix, type MessageModel, type ModelPick } from '../shared/model-prefix.ts'
import { batchText } from './coordinator-batch.ts'
import { parseOverride, type Override } from './router.ts'

const AGENT: Record<AgentId, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }

/** why a message must not be sent, if its prefix says so */
export function prefixProblem(text: string, files: boolean, installed: Map<AgentId, string[]>): string | undefined {
  const r = parseModelPrefix(text, files)
  if (r.kind === 'error') return r.message
  if (r.kind === 'pick' && !installed.has(r.pick.agent)) return `${AGENT[r.pick.agent]} não está instalado: o prefixo !${r.pick.family}-${r.pick.effort} precisa dele.`
  return undefined
}

export interface Batch {
  /** each message as it is kept in the chat: without the prefix, marked with the choice */
  said: { text: string; model?: MessageModel }[]
  pick?: ModelPick
  route: Override
  /** what the coordinator reads */
  asked: string
}

/** Messages that waited go out as one turn, so one choice holds for all: the latest typed. */
export function readBatch(items: { text: string }[], coordinator: AgentId | undefined): Batch {
  const read = items.map((m) => parseModelPrefix(m.text, true))
  const pick = read.flatMap((r) => (r.kind === 'pick' ? [r.pick] : [])).pop()
  const model: MessageModel | undefined = pick && { label: pick.label, effort: pick.effort, ...(pick.agent === coordinator ? {} : { threadsOnly: true }) }
  const said = items.map((m, i) => {
    const r = read[i]
    return r.kind === 'pick' ? { text: r.text, model } : { text: m.text }
  })
  const route: Override = pick ? { kind: 'pick', pick, text: said[0].text } : parseOverride(items[0].text)
  const asked = batchText([{ text: route.text }, ...said.slice(1)]) || '(veja os anexos)'
  return { said, pick, route, asked }
}

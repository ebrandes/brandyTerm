// Which models and efforts the machine that runs a message takes. Pure: used by main and renderer.
import { AGENT_NAMES, type AgentId, type AgentInfo, type Effort } from './types.ts'
import { agentAction } from './agent-actions.ts'
import { familiesOf, pickOf } from './model-choice.ts'
import { EFFORT_WORD, MODEL_FAMILIES, parseModelPrefix, threadPrefix, type ModelPick } from './model-prefix.ts'

export type Picks = NonNullable<AgentInfo['picks']>

/** `cliModels`: what the CLI lists; only a family with the effort in the id depends on it */
export function supportedPicks(agent: AgentId, cliModels: readonly string[] = []): Picks {
  return familiesOf(agent).flatMap((f) => {
    const efforts = f.effortInId ? f.efforts.filter((e) => cliModels.includes(`${f.id}-${e}`)) : [...f.efforts]
    return efforts.length ? [{ family: f.family, ...(f.id ? { id: f.id } : {}), efforts }] : []
  })
}

/** claude and codex list nothing themselves: the app's own list is what they take (agy fills its own) */
export const withPicks = (agents: AgentInfo[]): AgentInfo[] => agents.map((a) => (a.id === 'antigravity' ? a : { ...a, picks: supportedPicks(a.id) }))

/** why a model or effort is not in what an agent reported */
export function unlisted(info: AgentInfo | undefined, family?: string, effort?: Effort, machine?: string): string | undefined {
  const f = MODEL_FAMILIES.find((x) => x.family === family)
  if (!f || !info) return undefined
  const where = machine ? `em ${machine}` : 'neste computador'
  // a model that depends on what the CLI lists is not offered before it lists it
  if (!info.picks) return f.effortInId ? `${f.label} ainda não foi confirmado pelo CLI ${where}.` : undefined
  const got = info.picks.find((p) => p.family === f.family)
  if (!got) return `${f.label} não está disponível ${where}: o CLI não confirmou o modelo.`
  // the host turns the family into its own latest version: another one would run unannounced
  if (machine && got.id !== f.id) return `${machine} tem outra versão de ${f.family}: deixe o BrandyTerm dos dois computadores na mesma versão.`
  if (effort && !got.efforts.includes(effort)) return `${f.label} não aceita o esforço ${EFFORT_WORD[effort]} ${where}.`
  return undefined
}

/** why a choice cannot be offered; `machine`: the name of the other computer that owns the project */
export function whyNot(agents: AgentInfo[], machine: string | undefined, agent: AgentId, family?: string, effort?: Effort): string | undefined {
  // a version without the selector reports no list at all, and may read a prefix as plain text
  if (machine && !agents.some((a) => a.picks)) return `Atualize o BrandyTerm em ${machine}: a versão de lá não informa os modelos que aceita.`
  const info = agents.find((a) => a.id === agent)
  if (!info?.installed) {
    // the same test that puts "Instalar" on the AGENTES panel
    const missing = info && agentAction(info)?.kind === 'install'
    return `${AGENT_NAMES[agent]} indisponível${machine ? ` em ${machine}` : ''}: ${missing ? 'CLI não instalado, use Instalar no painel Agentes' : info?.note || 'não instalado'}.`
  }
  if (machine && !info.picks) return `${machine} ainda não confirmou os modelos do ${AGENT_NAMES[agent]}.`
  return unlisted(info, family, effort, machine)
}

/** a choice of this family that can be sent: the effort asked, else the highest one taken */
export function offeredPick(agents: AgentInfo[], machine: string | undefined, family: string, effort: Effort): ModelPick | undefined {
  const f = MODEL_FAMILIES.find((x) => x.family === family)
  if (!f) return undefined
  const ok = (e: Effort) => !whyNot(agents, machine, f.agent, family, e)
  const found = ok(effort) ? effort : [...f.efforts].reverse().find(ok)
  return found && pickOf(family, found)
}

const read = (text: string, files: boolean, thread: AgentId | undefined) => (thread ? threadPrefix(text, thread, files) : parseModelPrefix(text, files))

/** on the machine that runs: a prefix asking for what its CLI did not list stops there */
export function unlistedPrefix(text: string, files: boolean, thread: AgentId | undefined, agents: AgentInfo[]): string | undefined {
  const r = read(text, files, thread)
  return r.kind === 'pick' ? unlisted(agents.find((a) => a.id === r.pick.agent), r.pick.family, r.pick.effort) : undefined
}

/** in the message box: why what is about to be sent must not go */
export function sendProblem(text: string, files: boolean, thread: AgentId | undefined, agents: AgentInfo[], machine?: string): string | undefined {
  const r = read(text, files, thread)
  if (r.kind === 'error') return r.message
  if (r.kind !== 'pick') return undefined
  const why = whyNot(agents, machine, r.pick.agent, r.pick.family, r.pick.effort)
  return why && `${why} Troque a escolha de modelo ou o prefixo.`
}

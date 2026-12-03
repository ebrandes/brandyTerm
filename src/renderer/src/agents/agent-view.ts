// What the AGENTES panel shows and sends, for this computer or the one that owns the project. Pure.
import { agentAction, agentCommand, type ActionStatus, type AgentAction, type AgentCommand } from '../../../shared/agent-actions.ts'
import type { MachineInfo, MachineOs } from '../../../shared/remote/machine.ts'
import type { AgentInfo, Project } from '../../../shared/types.ts'

/** the paired computer that owns the project in view */
export type Owner = NonNullable<Project['machine']>

const PLATFORM: Record<MachineOs, string> = { mac: 'darwin', windows: 'win32', linux: 'linux' }

export const oldHost = (name: string) => `Atualize o BrandyTerm em ${name} para instalar daqui`

export interface AgentRow {
  agent: AgentInfo
  action: AgentAction | null
  /** as it runs on the computer that owns the CLIs */
  command: AgentCommand | null
}

/** `platform`: this computer's; an owner's own system wins */
export function agentRows(agents: AgentInfo[], platform: string, owner?: Owner): AgentRow[] {
  const on = owner ? PLATFORM[owner.os] : platform
  return agents.map((agent) => {
    const action = agentAction(agent)
    const command = action && agentCommand(agent.id, action.kind, on)
    return { agent, action: command ? action : null, command }
  })
}

/** why nothing can be asked of the owner; undefined for this computer */
export function blocked(owner?: Owner): string | undefined {
  if (!owner) return undefined
  if (!owner.online) return `${owner.name} está desconectado`
  return owner.agentAction ? undefined : oldHost(owner.name)
}

/** a failed call, in words: an older version refuses the channel or does not know it */
export function callError(error: unknown, owner?: Owner): string {
  const text = (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
  if (owner && /(Não permitido remotamente|Canal desconhecido): agents:/.test(text)) return oldHost(owner.name)
  return text
}

/** the "Em:" line of the confirmation */
export function place(machine: MachineInfo | undefined, owner?: Owner): string {
  if (owner) return owner.name
  return machine ? `este computador (${machine.name})` : 'este computador'
}

export const statusKey = (s: ActionStatus) => `${s.run ?? ''}:${s.agent}:${s.state}`

/**
 * The owner's action worth showing here: the one running, or the end of one this window followed
 * (asked for it, or saw it run) and has not closed. An old result is not news.
 */
export function ownerStatus(owner: Owner, followed: string | null, closed: string | null): ActionStatus | null {
  const s = owner.online ? owner.agentAction?.status : null
  if (!s) return null
  if (s.state === 'running') return s
  return followed === owner.id && statusKey(s) !== closed ? s : null
}

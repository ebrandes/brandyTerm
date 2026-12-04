import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { AgentInfo } from '../types'
import type { MachineInfo } from '../../../shared/remote/machine.ts'
import { SideSection } from './SideSection'
import { AgentActionConfirm } from './AgentActionConfirm'
import { AgentActionProgress } from './AgentActionProgress'
import { agentRows, blocked, place, type Owner } from '../agents/agent-view.ts'
import { useAgentActions } from '../agents/useAgentActions'
import { agentStatus, readyLabel } from '../side-summary'
import { api } from '../api'
import './agent-actions.css'

interface Props {
  /** this computer's */
  agents: AgentInfo[]
  machine?: MachineInfo
  /** set when the project in view belongs to a paired computer: its CLIs show, and actions run there */
  viewing?: Owner
}

/** "Agentes": each agent's state and what can be done about it. Nothing runs without a confirmation. */
export function AgentsSection({ agents, machine, viewing }: Props) {
  const [asking, setAsking] = useState<string | null>(null)
  // kept here, above the collapsible body, so closing the section loses nothing
  const actions = useAgentActions(viewing)
  const { status, running } = actions
  const key = (agent: string) => `${viewing?.id ?? ''}/${agent}`
  const rows = agentRows(viewing ? viewing.agents ?? [] : agents, api.platform, viewing)
  const why = blocked(viewing)
  const ready = rows.filter((r) => r.agent.installed).length
  const hint = viewing ? `${readyLabel(ready)} em ${viewing.name}` : readyLabel(ready)

  return (
    <SideSection id="agents" title="Agentes" summary={ready} hint={hint}>
      {viewing && <p className="agent-where">Em {viewing.name}</p>}
      {rows.map(({ agent: a, action, command }) => {
        const open = asking === key(a.id)
        const refusal = actions.refusal(a.id)
        return (
          <div key={a.id} data-row>
            <div className={`agent-row${a.installed ? '' : ' agent-off'}`} title={a.version ? `${a.version} · ${a.note}` : a.note}>
              <span className={`dot ${!a.installed ? 'dot-off' : a.outdated ? 'dot-partial' : 'dot-ok'}`} />
              <span>{a.name}</span>
              <span className="agent-note">{agentStatus(a)}</span>
              {action && command && (
                <button
                  className={`agent-action${action.primary ? ' primary-action' : ''}`}
                  aria-expanded={open}
                  aria-label={`${action.label} ${a.name}`}
                  title={why ?? action.hint}
                  disabled={running || !!why}
                  onClick={() => setAsking(open ? null : key(a.id))}
                >
                  {running && status?.agent === a.id ? <Loader2 size={12} className="spin" /> : action.label}
                </button>
              )}
            </div>
            {open && action && command && !running && !why && (
              <AgentActionConfirm
                title={`${action.label} ${a.name}`}
                place={place(machine, viewing)}
                command={command}
                onCancel={() => setAsking(null)}
                onRun={() => {
                  setAsking(null)
                  actions.run(a.id, action.kind, command.display)
                }}
                onRecheck={() => {
                  setAsking(null)
                  actions.recheck(a.id)
                }}
              />
            )}
            {refusal && <p className="stop-status stop-error" role="alert">{refusal}</p>}
            {status?.agent === a.id && (
              <AgentActionProgress
                status={status}
                missing={!a.installed && !a.found}
                onCancel={() => actions.cancel(a.id)}
                onRecheck={() => actions.recheck(a.id)}
                onClose={actions.close}
              />
            )}
          </div>
        )
      })}
      {why && <p className="agent-where" role="status">{why}</p>}
    </SideSection>
  )
}

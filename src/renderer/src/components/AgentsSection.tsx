import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { AgentInfo } from '../types'
import { agentAction, agentCommand, type ActionStatus, type AgentActionKind } from '../../../shared/agent-actions.ts'
import { SideSection } from './SideSection'
import { AgentActionConfirm } from './AgentActionConfirm'
import { AgentActionProgress } from './AgentActionProgress'
import { agentStatus, readyLabel } from '../side-summary'
import { api } from '../api'
import './agent-actions.css'

/** "Agentes": each agent's state and what can be done about it. Nothing runs without a confirmation. */
export function AgentsSection({ agents }: { agents: AgentInfo[] }) {
  const [asking, setAsking] = useState<string | null>(null)
  // kept here, above the collapsible body, so closing the section loses nothing
  const [status, setStatus] = useState<ActionStatus | null>(null)
  const [refused, setRefused] = useState<{ agent: string; error: string } | null>(null)
  useEffect(() => api.agentActions.onStatus(setStatus), [])
  const running = status?.state === 'running'

  const run = (agent: string, kind: AgentActionKind) => {
    setAsking(null)
    setRefused(null)
    setStatus(null)
    api.agentActions.run(agent, kind).then(
      (r) => r.ok || setRefused({ agent, error: r.error ?? 'não foi possível iniciar' }),
      (e) => setRefused({ agent, error: String(e) })
    )
  }
  const recheck = () => {
    setAsking(null)
    setRefused(null)
    api.agentActions.recheck().catch((e) => console.error(e))
  }

  const ready = agents.filter((a) => a.installed).length

  return (
    <SideSection id="agents" title="Agentes" summary={ready} hint={readyLabel(ready)}>
      {agents.map((a) => {
        const action = agentAction(a)
        const command = action && agentCommand(a.id, action.kind, api.platform)
        return (
          <div key={a.id}>
            <div className="agent-row" title={a.version ? `${a.version} · ${a.note}` : a.note}>
              <span className={`dot ${!a.installed ? 'dot-off' : a.outdated ? 'dot-partial' : 'dot-ok'}`} />
              <span>{a.name}</span>
              <span className="agent-note">{agentStatus(a)}</span>
              {action && command && (
                <button
                  className={`agent-action${action.primary ? ' primary-action' : ''}`}
                  aria-expanded={asking === a.id}
                  aria-label={`${action.label} ${a.name}`}
                  title={action.hint}
                  disabled={running}
                  onClick={() => setAsking(asking === a.id ? null : a.id)}
                >
                  {running && status.agent === a.id ? <Loader2 size={12} className="spin" /> : action.label}
                </button>
              )}
            </div>
            {asking === a.id && action && command && !running && (
              <AgentActionConfirm
                title={`${action.label} ${a.name}`}
                command={command}
                onCancel={() => setAsking(null)}
                onRun={() => run(a.id, action.kind)}
                onRecheck={recheck}
              />
            )}
            {refused?.agent === a.id && <p className="stop-status stop-error" role="alert">{refused.error}</p>}
            {status?.agent === a.id && (
              <AgentActionProgress
                status={status}
                missing={!a.installed && !a.found}
                onCancel={() => void api.agentActions.cancel()}
                onClose={() => setStatus(null)}
              />
            )}
          </div>
        )
      })}
    </SideSection>
  )
}

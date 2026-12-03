import { useEffect, useState } from 'react'
import type { ActionStatus, AgentActionKind } from '../../../shared/agent-actions.ts'
import { api } from '../api'
import { callError, ownerStatus, statusKey, type Owner } from './agent-view.ts'

interface Refusal { where: string; agent: string; error: string }

/** Install, update and their progress, on this computer or on the one that owns the project in view. */
export function useAgentActions(owner?: Owner) {
  const [local, setLocal] = useState<ActionStatus | null>(null)
  const [refused, setRefused] = useState<Refusal | null>(null)
  const [followed, setFollowed] = useState<string | null>(null)
  const [closed, setClosed] = useState<string | null>(null)
  useEffect(() => api.agentActions.onStatus(setLocal), [])

  const where = owner?.id ?? ''
  const theirs = owner?.agentAction?.status
  useEffect(() => {
    if (owner && theirs?.state === 'running') setFollowed(owner.id)
  }, [owner?.id, theirs?.state])

  const status = owner ? ownerStatus(owner, followed, closed) : local
  const remote = (channel: string, arg?: unknown) => api.remote.call({ machineId: where, channel, arg })
  const fail = (agent: string) => (e: unknown) => setRefused({ where, agent, error: callError(e, owner) })

  return {
    status,
    running: status?.state === 'running',
    /** why the last request for this agent did not start */
    refusal: (agent: string) => (refused?.where === where && refused.agent === agent ? refused.error : undefined),
    /** `expect`: the command the user just confirmed */
    run(agent: string, kind: AgentActionKind, expect: string) {
      setRefused(null)
      if (owner) {
        setClosed(theirs ? statusKey(theirs) : null)
        setFollowed(owner.id)
      } else setLocal(null)
      const asked = owner
        ? (remote('agents:action-run', { agent, kind, expect }) as Promise<{ ok: boolean; error?: string }>)
        : api.agentActions.run(agent, kind, expect)
      asked.then((r) => r.ok || setRefused({ where, agent, error: r.error ?? 'não foi possível iniciar' }), fail(agent))
    },
    recheck(agent: string) {
      setRefused(null)
      ;(owner ? remote('agents:recheck') : api.agentActions.recheck()).catch(fail(agent))
    },
    cancel(agent: string) {
      ;(owner ? remote('agents:action-cancel') : api.agentActions.cancel()).catch(fail(agent))
    },
    close() {
      if (owner && status) setClosed(statusKey(status))
      else setLocal(null)
    }
  }
}

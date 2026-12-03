// The model selector's state: one choice per message box, written into the message as its prefix.
import { useCallback, useMemo, useState } from 'react'
import { applyChoice, choiceOfThread, sameChoice, waitingPick } from '../../shared/model-choice.ts'
import { EFFORT_WORD, parseModelPrefix, prefixOf, type ModelPick } from '../../shared/model-prefix.ts'
import { sendProblem } from '../../shared/model-support.ts'
import type { AgentId, AgentInfo, Project, Thread } from './types'
import type { ModelPickerProps } from './components/ModelPicker'

const storageKey = (projectId: string) => `brandy:model-choice:${projectId}`

/** kept as the prefix itself: a stored choice follows the family's latest version */
function stored(projectId: string): ModelPick | undefined {
  const r = parseModelPrefix(localStorage.getItem(storageKey(projectId)) ?? '', true)
  return r.kind === 'pick' ? r.pick : undefined
}

const NONE: AgentInfo[] = []

export function useModelChoice(draftKey: string, project: Project | undefined, thread: Thread | undefined, localAgents: AgentInfo[]) {
  // a project of another computer runs there: only what that one reports is offered
  const away = project?.machine?.remote ? project.machine : undefined
  const agents = away ? away.agents ?? NONE : localAgents
  // null: back to automatic in this box
  const [picked, setPicked] = useState<Record<string, ModelPick | null>>({})
  const chosen = picked[draftKey]
  const projectId = project?.id ?? ''
  // what the thread will run with: a choice still waiting in line comes before what it runs now
  const current = useMemo(
    () => thread && (waitingPick(thread.agent, thread.queued) ?? choiceOfThread({ agent: thread.agent, model: thread.model, effort: thread.effort })),
    [thread?.agent, thread?.model, thread?.effort, thread?.queued]
  )
  const saved = useMemo(() => (thread || !projectId ? undefined : stored(projectId)), [projectId, !!thread])
  const value = chosen === undefined ? (thread ? current : saved) : chosen ?? undefined

  const set = useCallback((pick: ModelPick | undefined) => {
    if (!draftKey.endsWith(':main')) return setPicked((all) => ({ ...all, [draftKey]: pick ?? null }))
    if (pick) localStorage.setItem(storageKey(projectId), prefixOf(pick))
    else localStorage.removeItem(storageKey(projectId))
    setPicked((all) => ({ ...all, [draftKey]: pick ?? null }))
  }, [draftKey, projectId])

  const lockedAgent = thread?.agent
  const machine = away?.name

  /** what goes out for a typed text, or why it must not go */
  const compose = useCallback((typed: string, files: boolean): { text: string; error?: string } => {
    // a thread is only told of a choice that changes what it runs with
    const text = applyChoice(typed, lockedAgent && sameChoice(value, current) ? undefined : value, files)
    const error = sendProblem(text, files, lockedAgent, agents, machine)
    return error ? { text, error } : { text }
  }, [value, current, lockedAgent, agents, machine])

  /** after a send: a thread now shows what it runs with, unless the text went out as typed */
  const sent = useCallback((typed: string, out: string) => {
    if (!lockedAgent || typed === out) return
    setPicked(({ [draftKey]: _, ...rest }) => rest)
  }, [draftKey, lockedAgent])

  // who coordinates: the project's choice, else the first one installed (as main picks it)
  const has = (id: AgentId) => agents.some((a) => a.id === id && a.installed)
  const own = project?.coordinator.agent
  const coordinator = thread ? undefined : own && (away || has(own)) ? own : (['claude', 'codex'] as AgentId[]).find(has)
  const fallback = thread && `${thread.model ?? 'modelo padrão'} · ${EFFORT_WORD[thread.effort]}`
  const planning = thread?.agent === 'claude' && !!thread.plan && !thread.plan.done
  const picker = useMemo<ModelPickerProps>(
    () => ({ agents, value, onChange: set, lockedAgent, coordinatorAgent: coordinator, fallback, machine, planning }),
    [agents, value, set, lockedAgent, coordinator, fallback, machine, planning]
  )

  return useMemo(() => ({ picker, compose, sent }), [picker, compose, sent])
}

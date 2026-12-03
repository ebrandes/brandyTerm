// The model selector's state: one choice per message box, written into the message as its prefix.
import { useCallback, useMemo, useState } from 'react'
import { applyChoice, choiceOfThread, sameChoice } from '../../shared/model-choice.ts'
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
  const current = useMemo(
    () => thread && choiceOfThread({ agent: thread.agent, model: thread.model, effort: thread.effort }),
    [thread?.agent, thread?.model, thread?.effort]
  )
  const saved = useMemo(() => (thread || !projectId ? undefined : stored(projectId)), [projectId, !!thread])
  const value = chosen === undefined ? (thread ? current : saved) : chosen ?? undefined

  const set = useCallback((pick: ModelPick | undefined) => {
    if (!draftKey.endsWith(':main')) return setPicked((all) => ({ ...all, [draftKey]: pick ?? null }))
    if (pick) localStorage.setItem(storageKey(projectId), prefixOf(pick))
    else localStorage.removeItem(storageKey(projectId))
    setPicked((all) => ({ ...all, [draftKey]: pick ?? null }))
  }, [draftKey, projectId])

  /** what goes out for a typed text, or why it must not go */
  const compose = (typed: string, files: boolean): { text: string; error?: string } => {
    // a thread is only told of a choice that changes what it runs with
    const text = applyChoice(typed, thread && sameChoice(value, current) ? undefined : value, files)
    const error = sendProblem(text, files, thread?.agent, agents, away?.name)
    return error ? { text, error } : { text }
  }

  /** after a send: a thread now shows what it runs with, unless the text went out as typed */
  const sent = (typed: string, out: string) => {
    if (!thread || typed === out) return
    setPicked(({ [draftKey]: _, ...rest }) => rest)
  }

  // who coordinates: the project's choice, else the first one installed (as main picks it)
  const has = (id: AgentId) => agents.some((a) => a.id === id && a.installed)
  const own = project?.coordinator.agent
  const coordinator = thread ? undefined : own && (away || has(own)) ? own : (['claude', 'codex'] as AgentId[]).find(has)
  const picker: ModelPickerProps = {
    agents,
    value,
    onChange: set,
    lockedAgent: thread?.agent,
    coordinatorAgent: coordinator,
    fallback: thread && `${thread.model ?? 'modelo padrão'} · ${EFFORT_WORD[thread.effort]}`,
    machine: away?.name
  }

  return { picker, compose, sent }
}

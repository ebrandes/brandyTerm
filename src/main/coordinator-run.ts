// How the coordinator's agent is called for one turn.
import type { AgentId, Attachment, Project } from '../shared/types.ts'
import { threadModel, type ModelPick } from '../shared/model-prefix.ts'
import type { RunOpts } from './adapters/types.ts'
import { PLAN_SCHEMA } from './coordinator.ts'
import { coordinatorAutocompact } from './coordinator-memory.ts'
import { COORDINATOR_RULES } from './coordinator-rules.ts'

/** `pick` is what the user typed for this message; one of another agent leaves the defaults. */
export function coordinatorRunOpts(p: Project, agent: AgentId, prompt: string, attachments?: Attachment[], pick?: ModelPick): RunOpts {
  const own = pick?.agent === agent ? pick : undefined
  return {
    cwd: p.path!,
    prompt,
    sessionId: p.coordinator.sessionId,
    tools: 'none',
    keepAlive: p.id,
    appendSystem: agent === 'claude' ? COORDINATOR_RULES : undefined,
    autocompact: coordinatorAutocompact(),
    model: own && threadModel(own),
    effort: own?.effort ?? (agent === 'claude' ? 'medium' : 'low'),
    schema: PLAN_SCHEMA,
    attachments,
    tag: { kind: 'coordinator', projectId: p.id }
  }
}

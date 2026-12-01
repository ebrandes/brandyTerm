import type { AgentId, Project } from '../shared/types.ts'
import type { PlannedTask } from './coordinator.ts'
import { routeDeps, routeTasks, type Override } from './router.ts'

/** /rota for a project's new threads, with what is installed */
export function routeThreadTasks(tasks: PlannedTask[], override: Override, p: Project, installed: Map<AgentId, string[]>): Promise<PlannedTask[]> {
  return routeTasks(tasks, override, routeDeps(p.path!, p.threads, installed.has('claude')))
}

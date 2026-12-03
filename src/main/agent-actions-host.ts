// The channels behind the AGENTES panel, without Electron: the same for this machine's window and
// for a paired computer, which only names an agent and an action.
import { agentCommand, type ActionStatus, type AgentActionReport, type AgentActionRequest } from '../shared/agent-actions.ts'
import { createActionReport } from './agent-action-report.ts'
import { createActionRunner } from './agent-actions.ts'
import { ruleOf } from './rpc/channels.ts'
import type { Registry } from './rpc/registry.ts'

export const OTHER_COMMAND = 'O comando deste computador é diferente do que você confirmou: deixe o BrandyTerm dos dois na mesma versão.'

type RunnerDeps = Omit<Parameters<typeof createActionRunner>[0], 'onStatus' | 'after'>

export interface AgentActionsHost {
  /** detects the agents again */
  detect: () => Promise<void>
  /** brings into this process the folders an installer added to PATH; true when there were any */
  refreshPath: () => Promise<boolean>
  /** this machine's window */
  onStatus: (s: ActionStatus) => void
  /** the paired machines, through the pushed state */
  publish: (report: AgentActionReport) => void
  runner?: RunnerDeps
  platform?: NodeJS.Platform
}

export function registerAgentActions(registry: Registry, { detect, refreshPath, onStatus, publish, runner: deps, platform = process.platform }: AgentActionsHost): () => void {
  const redetect = async () => {
    await refreshPath().catch(() => false)
    await detect()
  }
  const report = createActionReport(publish)
  const runner = createActionRunner({
    ...deps,
    platform,
    after: redetect,
    onStatus: (status) => {
      report.update(status)
      onStatus(status)
    }
  })
  // the command itself comes from this machine's fixed table: `expect` can only refuse it
  registry.add('agents:action-run', (a?: AgentActionRequest) => {
    const command = a && agentCommand(String(a.agent), a.kind, platform)
    if (command && a.expect !== undefined && a.expect !== command.display) return { ok: false, error: OTHER_COMMAND }
    return runner.run(a?.agent ?? '', a?.kind as AgentActionRequest['kind'])
  }, ruleOf('agents:action-run'))
  registry.add('agents:action-cancel', () => runner.cancel(), ruleOf('agents:action-cancel'))
  registry.add('agents:recheck', () => redetect(), ruleOf('agents:recheck'))
  // at startup, behind the window: a CLI in a folder this process did not get still shows up
  void refreshPath().then((more) => (more ? detect() : undefined)).catch(() => {})
  return () => {
    runner.cancel()
    report.dispose()
  }
}

// The AGENTES panel's install and update buttons, for this machine's window and the computers
// paired with it. A phone is refused (remote/phone-policy.ts).
import { app, type BrowserWindow } from 'electron'
import { registerAgentActions } from './agent-actions-host.ts'
import { refreshProcessPath } from './agent-path.ts'
import { diagLog } from './diag-log.ts'
import { registry } from './rpc/registry.ts'
import type { AgentActionReport } from '../shared/agent-actions.ts'

export interface AgentActionsEngine {
  refreshAgents(): Promise<void>
  setAgentAction(report: AgentActionReport): void
}

export function registerAgentActionsIpc(getWin: () => BrowserWindow | null, engine: AgentActionsEngine): void {
  const dispose = registerAgentActions(registry, {
    detect: () => engine.refreshAgents(),
    refreshPath: () => refreshProcessPath(),
    publish: (report) => engine.setAgentAction(report),
    onStatus: (status) => {
      if (status.state !== 'running')
        diagLog('agents', status.state === 'done' ? 'info' : 'warn', 'agent action finished', { agent: status.agent, kind: status.kind, error: status.error })
      const win = getWin()
      if (win && !win.isDestroyed()) win.webContents.send('agents:action-status', status)
    }
  })
  app.once('before-quit', dispose)
}

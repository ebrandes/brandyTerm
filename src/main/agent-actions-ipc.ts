// The AGENTES panel's install and update buttons. This machine's window only: a paired machine
// never gets to install anything here.
import { app, type BrowserWindow } from 'electron'
import { createActionRunner } from './agent-actions.ts'
import { diagLog } from './diag-log.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import type { AgentActionKind } from '../shared/agent-actions.ts'

export function registerAgentActionsIpc(getWin: () => BrowserWindow | null, detect: () => Promise<void>): void {
  const runner = createActionRunner({
    after: detect,
    onStatus: (status) => {
      if (status.state !== 'running')
        diagLog('agents', status.state === 'done' ? 'info' : 'warn', 'agent action finished', { agent: status.agent, kind: status.kind, error: status.error })
      const win = getWin()
      if (win && !win.isDestroyed()) win.webContents.send('agents:action-status', status)
    }
  })
  // the caller names an agent and an action; the command itself comes from the fixed table
  registry.add('agents:action-run', (a?: { agent: string; kind: AgentActionKind }) => runner.run(a?.agent ?? '', a?.kind as AgentActionKind), ruleOf('agents:action-run'))
  registry.add('agents:action-cancel', () => runner.cancel(), ruleOf('agents:action-cancel'))
  registry.add('agents:recheck', () => detect(), ruleOf('agents:recheck'))
  app.once('before-quit', () => runner.cancel())
}

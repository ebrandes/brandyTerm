import type { ActionStatus } from '../../../shared/agent-actions.ts'

interface Props {
  status: ActionStatus
  /** the app still does not find the CLI */
  missing: boolean
  onCancel: () => void
  onClose: () => void
}

export function AgentActionProgress({ status, missing, onCancel, onClose }: Props) {
  const running = status.state === 'running'
  // a success needs no log; a failure shows enough to understand it
  const lines = status.state === 'done' ? [] : status.lines.slice(running ? -4 : -12)
  return (
    <div className="agent-progress">
      {lines.length > 0 && <pre className="agent-log">{lines.join('\n')}</pre>}
      <div className="stop-status" role={status.state === 'error' ? 'alert' : 'status'}>
        {running && <span>rodando…</span>}
        {status.state === 'done' && (
          <span className="stop-done">
            {status.kind === 'install' && missing ? 'terminou, mas o CLI não está no PATH do app: reinicie o BrandyTerm' : 'concluído'}
          </span>
        )}
        {status.state === 'error' && <span className="stop-error">falhou: {status.error}</span>}
        <button onClick={running ? onCancel : onClose}>{running ? 'Interromper' : 'Fechar'}</button>
      </div>
    </div>
  )
}

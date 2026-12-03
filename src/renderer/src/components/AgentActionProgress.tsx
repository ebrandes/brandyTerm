import type { ActionStatus } from '../../../shared/agent-actions.ts'

interface Props {
  status: ActionStatus
  /** the app still does not find the CLI */
  missing: boolean
  onCancel: () => void
  onRecheck: () => void
  onClose: () => void
}

export function AgentActionProgress({ status, missing, onCancel, onRecheck, onClose }: Props) {
  const running = status.state === 'running'
  const lost = status.state === 'done' && status.kind === 'install' && missing
  // a success needs no log; a failure shows enough to understand it
  const lines = status.state === 'done' ? [] : status.lines.slice(running ? -4 : -12)
  return (
    <div className="agent-progress">
      {lines.length > 0 && <pre className="agent-log">{lines.join('\n')}</pre>}
      <div className="stop-status" role={status.state === 'error' ? 'alert' : 'status'}>
        {running && <span>rodando…</span>}
        {status.state === 'done' && (
          <span className="stop-done">
            {lost ? 'terminou, mas o CLI ainda não foi encontrado' : 'concluído'}
          </span>
        )}
        {status.state === 'error' && <span className="stop-error">falhou: {status.error}</span>}
        {lost && <button onClick={onRecheck}>Verificar de novo</button>}
        <button onClick={running ? onCancel : onClose}>{running ? 'Interromper' : 'Fechar'}</button>
      </div>
    </div>
  )
}

import type { AgentCommand } from '../../../shared/agent-actions.ts'
import './detected-procs.css'

interface Props {
  title: string
  /** the computer it runs on */
  place: string
  command: AgentCommand
  onCancel: () => void
  onRun: () => void
  onRecheck: () => void
}

/** Shows exactly what would run. A command that is not ours to run is only shown. */
export function AgentActionConfirm({ title, place, command, onCancel, onRun, onRecheck }: Props) {
  return (
    <div className="agent-box stop-confirm" role="group" aria-label={title} onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onCancel()
    }}>
      <p>{title}</p>
      <p className="stop-hint">Em: <strong>{place}</strong></p>
      <code className="agent-command">{command.display}</code>
      <p className="stop-hint">{command.note}</p>
      <div className="stop-actions">
        <button onClick={onCancel} autoFocus>Cancelar</button>
        <button className="stop-go" onClick={command.runnable ? onRun : onRecheck}>
          {command.runnable ? 'Rodar' : 'Verificar de novo'}
        </button>
      </div>
    </div>
  )
}

import { createPortal } from 'react-dom'
import { onBackdrop } from './confirm-dismiss'

interface Props {
  machine: string
  /** the folder, as the machine that owns it spells it */
  dir: string
  busy: boolean
  error?: string
  onCancel: () => void
  onConfirm: () => void
}

/** The explicit yes before a folder of another machine can be read; Cancelar, Esc and a press outside refuse. */
export function RemoteGrantConfirm({ machine, dir, busy, error, onCancel, onConfirm }: Props) {
  return createPortal(
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Liberar pasta" onMouseDown={onBackdrop(onCancel)}>
      <div className="modal">
        <h3>Liberar esta pasta de {machine}?</h3>
        <p><code>{dir}</code></p>
        <p>
          Este computador vai poder ver os arquivos dela e das subpastas, mesmo depois de fechar o app. Quem usa {machine} pode
          remover em Acesso remoto → Pastas liberadas.
        </p>
        {error && <p className="rp-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button onClick={onCancel} autoFocus>Cancelar</button>
          <button className="primary" disabled={busy} onClick={onConfirm}>{busy ? 'Liberando…' : 'Liberar e ver'}</button>
        </div>
      </div>
    </div>,
    document.body
  )
}

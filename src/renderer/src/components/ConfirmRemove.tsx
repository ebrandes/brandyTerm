import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { bindEscape, onBackdrop } from './confirm-dismiss'

interface Props {
  /** what is being removed, as the user knows it */
  name: string
  /** the dialog's accessible name */
  label: string
  /** what removing it means */
  children: ReactNode
  onCancel: () => void
  onConfirm: () => void
}

/** "Remover “x”?": only the danger button confirms; Cancelar, Esc and a press outside cancel. */
export function ConfirmRemove({ name, label, children, onCancel, onConfirm }: Props) {
  useEffect(() => bindEscape(window, onCancel), [onCancel])
  // portal: the sidebar's section styles must not leak into the dialog
  return createPortal(
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={label} onMouseDown={onBackdrop(onCancel)}>
      <div className="modal">
        <h3>Remover “{name}”?</h3>
        <p>{children}</p>
        <div className="modal-actions">
          <button onClick={onCancel} autoFocus>Cancelar</button>
          <button className="danger" onClick={onConfirm}>Remover</button>
        </div>
      </div>
    </div>,
    document.body
  )
}

import { ArrowUp, Loader2, Square } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { stopGuarded, type SendMode } from '../send-mode'

interface Props {
  mode: SendMode
  sending?: boolean
  canSend: boolean
  onStop?: () => void
}

/** The button at the corner of the message box: sends, or stops the run while the box is empty. */
export function SendButton({ mode, sending, canSend, onStop }: Props) {
  const since = useRef(0)
  useLayoutEffect(() => {
    if (mode === 'stop') since.current = Date.now()
  }, [mode])

  // distinct keys: a click must never end on a button that has just changed its type
  if (mode === 'stop') {
    return (
      <button key="stop" type="button" className="send-btn stop" aria-label="Parar" title="Parar (Esc duas vezes)" onClick={() => !stopGuarded(since.current, Date.now()) && onStop?.()}>
        <Square size={13} fill="currentColor" />
      </button>
    )
  }
  return (
    <button key="send" type="submit" className="send-btn" aria-label="Enviar" disabled={!canSend}>
      {sending ? <Loader2 size={16} className="spin" /> : <ArrowUp size={17} />}
    </button>
  )
}

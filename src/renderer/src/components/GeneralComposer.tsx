import { ArrowUp, Square } from 'lucide-react'
import { useEffect, useRef } from 'react'

interface Props {
  draft: string
  onDraft: (text: string) => void
  onSend: (text: string) => void
  /** shown while an answer or a clone is running */
  onStop?: () => void
  disabled?: boolean
}

export function GeneralComposer({ draft, onDraft, onSend, onStop, disabled }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [draft])
  const send = () => {
    const text = draft.trim()
    if (text && !disabled) onSend(text)
  }
  return (
    <div className="composer-wrap">
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send() }}>
        <textarea
          ref={ref}
          rows={1}
          autoFocus
          value={draft}
          placeholder="Pergunte algo ou peça algo de um projeto…"
          aria-label="Mensagem para o chat geral"
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        {onStop && (
          <button type="button" className="icon-btn" onClick={onStop} aria-label="Parar" title="Parar">
            <Square size={14} />
          </button>
        )}
        <button type="submit" className="send-btn" aria-label="Enviar" disabled={disabled || !draft.trim()}>
          <ArrowUp size={17} />
        </button>
      </form>
    </div>
  )
}

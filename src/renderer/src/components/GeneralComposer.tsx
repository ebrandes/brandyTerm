import { useEffect, useRef } from 'react'
import { sendMode } from '../send-mode'
import { useEscCancel } from '../use-esc-cancel'
import { SendButton } from './SendButton'
import './attach.css'

interface Props {
  draft: string
  onDraft: (text: string) => void
  onSend: (text: string) => void
  /** present while an answer or a clone is running: the stop button, or Esc twice, ends it */
  onStop?: () => void
  disabled?: boolean
  /** why the draft was not sent */
  error?: string
}

export function GeneralComposer({ draft, onDraft, onSend, onStop, disabled, error }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [draft])
  const mode = sendMode({ stoppable: !!onStop, draft, files: 0 })
  const esc = useEscCancel(mode === 'stop' && onStop ? { id: 'general', run: onStop } : undefined)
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
            if (esc.onKey(e)) return
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        <SendButton mode={mode} canSend={!disabled && !!draft.trim()} onStop={onStop} />
      </form>
      {error && <div className="composer-error" role="alert">{error}</div>}
      {esc.armed && (
        <div className="composer-hint" role="status">
          Esc de novo para cancelar a resposta
        </div>
      )}
    </div>
  )
}

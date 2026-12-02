import { useState } from 'react'
import { Info, RotateCcw, Send, Square, TriangleAlert } from 'lucide-react'
import { isAlert } from '../../../shared/thread-watch'
import type { Thread } from '../types'
import { api } from '../api'
import { report } from '../notice'
import './watch-banner.css'

/** What the watcher found in a running thread. A warning comes with the ways out: cancel it, or interrupt it to redirect or resume. */
export function WatchBanner({ t, projectId, onCancel }: { t: Thread; projectId: string; onCancel: () => void }) {
  const [sending, setSending] = useState(false)
  if (!t.watch) return null
  if (!isAlert(t.watch.kind))
    return (
      <div className="watch watch-info" role="status">
        <p>
          <Info size={13} /> {t.watch.detail}
        </p>
      </div>
    )
  const waiting = !!t.queued?.some((q) => q.state === 'queued')

  const interrupt = () => {
    setSending(true)
    void api
      .interruptThread({ projectId, threadId: t.id })
      .catch(report)
      .finally(() => setSending(false))
  }

  return (
    <div className="watch" role="alert">
      <p>
        <TriangleAlert size={13} /> {t.watch.detail}
      </p>
      <div className="watch-actions">
        <button className="watch-main" disabled={sending} onClick={interrupt}>
          {waiting ? <Send size={11} /> : <RotateCcw size={11} />} {waiting ? 'Interromper e enviar' : 'Retomar'}
        </button>
        <button onClick={onCancel}>
          <Square size={9} /> Cancelar
        </button>
      </div>
      {!waiting && <small>Retomar interrompe e manda seguir de onde parou. Para redirecionar, escreva abaixo e use “Interromper e enviar”.</small>}
    </div>
  )
}

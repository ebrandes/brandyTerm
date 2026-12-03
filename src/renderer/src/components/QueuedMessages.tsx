import { useState } from 'react'
import { Clock, Pencil, Send, TriangleAlert, X } from 'lucide-react'
import type { QueuedMessage } from '../../../shared/queued-message.ts'
import { parseModelPrefix } from '../../../shared/model-prefix.ts'
import { MessageFiles } from './MessageFiles'
import { api } from '../api'
import { report } from '../notice'
import './queued-messages.css'

interface Props {
  projectId: string
  /** absent: the coordinator's queue */
  threadId?: string
  items?: QueuedMessage[]
  /** the thread is busy with something else: a message in line can interrupt it */
  running?: boolean
}

function Item({ item, projectId, threadId, running }: { item: QueuedMessage; projectId: string; threadId?: string; running?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null)
  const ref = { projectId, threadId, id: item.id }
  const held = item.state === 'held'
  const canSave = !!editing?.trim() || !!item.attachments?.length
  // the coordinator's queue reads the `!model-effort` prefix again when the message goes out
  const prefix = !threadId && editing !== null ? parseModelPrefix(editing, !!item.attachments?.length) : undefined
  const error = prefix?.kind === 'error' ? prefix.message : undefined

  const save = () => {
    if (editing === null || !canSave || error) return
    void api.editQueued({ ...ref, text: editing }).catch(report)
    setEditing(null)
  }

  return (
    <li className={`qm-item${held ? ' qm-held' : ''}`}>
      <div className="qm-head">
        <span className="qm-badge">
          {held ? <TriangleAlert size={11} /> : <Clock size={11} />} {held ? 'não enviada' : 'na fila'}
        </span>
        <span className="qm-actions">
          {held && (
            <button className="qm-main" onClick={() => void api.resendQueued(ref).catch(report)}>
              <Send size={11} /> Enviar agora
            </button>
          )}
          {!held && running && threadId && editing === null && (
            <button
              onClick={() => void api.interruptThread({ projectId, threadId }).catch(report)}
              title="Para o que a thread está fazendo e entrega agora as mensagens da fila"
            >
              <Send size={11} /> Interromper e enviar
            </button>
          )}
          {editing === null && (
            <button onClick={() => setEditing(item.text)}>
              <Pencil size={11} /> Editar
            </button>
          )}
          <button onClick={() => void api.cancelQueued(ref).catch(report)}>
            <X size={11} /> Cancelar
          </button>
        </span>
      </div>
      {editing === null ? (
        item.text && <div className="qm-text">{item.text}</div>
      ) : (
        <div className="qm-edit">
          <textarea
            autoFocus
            rows={3}
            value={editing}
            aria-label="Editar mensagem na fila"
            onChange={(e) => setEditing(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(null)
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                save()
              }
            }}
          />
          {error && <div className="composer-error" role="alert">{error}</div>}
          <span className="qm-actions">
            <button className="qm-main" disabled={!canSave || !!error} onClick={save}>
              Salvar
            </button>
            <button onClick={() => setEditing(null)}>Descartar edição</button>
          </span>
        </div>
      )}
      {item.attachments?.length ? <MessageFiles items={item.attachments} projectId={projectId} /> : null}
    </li>
  )
}

/** Messages sent while the thread or the coordinator was busy, above the message box until delivered. */
export function QueuedMessages({ projectId, threadId, items, running }: Props) {
  if (!items?.length) return null
  return (
    <ul className="qm" aria-label="Mensagens na fila">
      {items.map((item) => (
        <Item key={item.id} item={item} projectId={projectId} threadId={threadId} running={running} />
      ))}
    </ul>
  )
}

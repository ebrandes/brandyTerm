import type { ApplyItem } from '../../../shared/apply-queue.ts'
import { queueCard } from '../../../shared/apply-pending.ts'
import { api } from '../api'
import { report } from '../notice'
import './apply-actions.css'

/** What the user can do with a request: the same buttons on the panel and on the thread's card. */
export function ApplyActions({ item }: { item: ApplyItem }) {
  const run = (action: (id: string) => Promise<void>) => () => void action(item.id).catch(report)
  const waiting = item.status === 'approval'
  return (
    <div className="aq-actions">
      {waiting && <button type="button" className="aq-main" onClick={run((id) => api.approveApply(id))}>Aprovar</button>}
      {item.status === 'failed' && <button type="button" className="aq-main" onClick={run((id) => api.retryApply(id))}>Tentar de novo</button>}
      <button type="button" onClick={run((id) => api.cancelApply(id))}>
        {item.status === 'applied' ? 'OK' : item.status === 'pending' ? 'Cancelar' : 'Descartar'}
      </button>
      {waiting && !queueCard(item).deferred && (
        <button type="button" onClick={run((id) => api.deferApply(id))}>Deixar para depois</button>
      )}
    </div>
  )
}

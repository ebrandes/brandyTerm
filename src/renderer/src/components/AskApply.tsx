import { useContext } from 'react'
import { applyEffects, approvalsFor, queueCard, type PendingAsk } from '../../../shared/apply-pending.ts'
import { ApplyItems } from '../apply-items'
import { ApplyActions } from './ApplyActions'

/** On a pendency card: the requests of the apply queue it waits on, decided right there. */
export function AskApply({ projectId, threadId, ask }: { projectId: string; threadId: string; ask: PendingAsk }) {
  const items = approvalsFor(useContext(ApplyItems) ?? [], projectId, threadId, ask)
  if (!items.length) return null
  return (
    <ul className="ask-apply" aria-label="Aplicações aguardando você">
      {items.map((item) => (
        <li key={item.id}>
          <div className="ask-apply-label">O que será aplicado</div>
          <div className="ask-apply-title">{item.title}</div>
          {queueCard(item).deferred && <div className="ask-apply-later" role="status">Adiado · pode aprovar quando quiser</div>}
          <ApplyActions item={item} />
          <dl className="ask-apply-effects">
            {applyEffects(item).map(({ label, effect }) => (
              <div key={label}>
                <dt>{label}:</dt> <dd>{effect}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

import { useContext } from 'react'
import type { ApplyItem, ApplyQueueView } from '../../../shared/apply-queue.ts'
import { statusLine } from '../../../shared/apply-queue.ts'
import type { Project } from '../types'
import { ApplyActions } from './ApplyActions'
import { SideFlat } from './SideSection'
import './apply-queue.css'

/** who the request is waiting on, when it is waiting */
function tag(item: ApplyItem): string | undefined {
  if (item.status === 'approval') return item.deferredAt ? 'para depois' : 'precisa de você'
  if (item.status === 'pending' && item.auto) return 'automático'
  return undefined
}

function Row({ item, project, line }: { item: ApplyItem; project?: string; line: string }) {
  const files = `${item.worktree}\n${item.branch} · ${item.head.slice(0, 8)}\n\n${item.files.join('\n')}`
  const label = tag(item)
  return (
    <li className={`aq-item aq-${item.status}${item.deferredAt ? ' aq-deferred' : ''}`} data-row>
      {label && <span className="aq-tag">{label}</span>}
      <div className="aq-title" title={files}>{item.title}</div>
      <div className="aq-sub" title={files}>
        {project ? `${project} · ` : ''}{item.files.length === 1 ? '1 arquivo' : `${item.files.length} arquivos`}
      </div>
      <div className="aq-status" role="status" title={line}>{line}</div>
      {item.status !== 'applying' && <ApplyActions item={item} />}
    </li>
  )
}

/** Sidebar "Aplicações": worktrees waiting to go into a project folder. Hidden while there are none. */
export function ApplyQueuePanel({ queue, projects }: { queue?: ApplyQueueView; projects: Project[] }) {
  const flat = !!useContext(SideFlat)
  if (!queue?.items.length) return null
  const blocking = queue.items.filter((i) => i.status === 'pending' || i.status === 'failed' || i.status === 'applying')
  return (
    <section className="aq" aria-label="Aplicações">
      {!flat && <h2 className="side-title">Aplicações</h2>}
      <ul>
        {queue.items.map((item) => {
          const at = blocking.indexOf(item)
          return (
            <Row
              key={item.id}
              item={item}
              project={projects.find((p) => p.id === item.projectId)?.name}
              line={statusLine(item, queue.running, blocking.slice(0, Math.max(at, 0)))}
            />
          )
        })}
      </ul>
    </section>
  )
}

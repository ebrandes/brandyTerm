import { useState, type ReactNode } from 'react'
import { FileText, Plus } from 'lucide-react'
import type { UserPlugin } from '../types'
import { SideSection } from '../components/SideSection'
import { LogsModal } from '../connectors/LogsModal'
import { AddedPluginRow } from './AddedPluginRow'
import { AddPluginDialog } from './AddPluginDialog'
import './plugins.css'

interface Props {
  kind: 'plugin' | 'tool'
  /** how many built-in rows come as children */
  builtIn: number
  /** packages installed by the app; they are listed under "Plugins" */
  added: UserPlugin[]
  projectId?: string
  children: ReactNode
}

/** Sidebar "Plugins" and "Ferramentas", each with its add and log buttons. */
export function PluginSection({ kind, builtIn, added, projectId, children }: Props) {
  const [adding, setAdding] = useState(false)
  const [logs, setLogs] = useState(false)
  const tool = kind === 'tool'
  const rows = tool ? [] : added
  const addLabel = tool ? 'Adicionar ferramenta ou skill' : 'Adicionar plugin ou skill'
  return (
    <>
      <SideSection
        id={tool ? 'tools' : 'plugins'}
        title={tool ? 'Ferramentas' : 'Plugins'}
        summary={builtIn + rows.length}
        actions={
          <>
            <button className="icon-btn" onClick={() => setAdding(true)} aria-label={addLabel} title={addLabel}>
              <Plus size={14} />
            </button>
            <button className="icon-btn" onClick={() => setLogs(true)} aria-label="Ver logs de diagnóstico" title="Ver logs de diagnóstico">
              <FileText size={13} />
            </button>
          </>
        }
      >
        {children}
        {rows.map((p) => (
          <AddedPluginRow key={p.id} plugin={p} />
        ))}
      </SideSection>
      {adding && <AddPluginDialog tool={tool} projectId={projectId} onClose={() => setAdding(false)} />}
      {logs && <LogsModal area="plugins" onClose={() => setLogs(false)} />}
    </>
  )
}

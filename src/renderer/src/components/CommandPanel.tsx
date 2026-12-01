import { useEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { PanelKind } from '../../../shared/panel-commands'
import { panelList } from '../../../shared/panel-list'
import type { LoadoutSource } from '../../../shared/thread-loadout'
import type { AgentId, Project, SlashCommand } from '../types'
import { AddPluginDialog } from '../plugins/AddPluginDialog'
import { AddConnectorDialog } from '../connectors/AddConnectorDialog'
import '../connectors/connectors.css'
import './command-panel.css'

const TEXT = {
  plugins: { title: 'Plugins disponíveis', empty: 'Nenhum plugin disponível aqui.', add: 'Instalar plugin pelo “+”' },
  skills: { title: 'Skills disponíveis', empty: 'Nenhuma skill disponível aqui.', add: 'Instalar skill pelo “+”' },
  mcps: { title: 'MCPs e conectores disponíveis', empty: 'Nenhum MCP ou conector disponível aqui.', add: 'Adicionar conector pelo “+”' }
}

/** What the windows read: the app state, the project in view and who would answer (thread or coordinator). */
export interface PanelContext {
  source: LoadoutSource
  project: Project
  agent?: AgentId
  /** undefined for the coordinator's box */
  threadId?: string
}

interface Props extends PanelContext {
  kind: PanelKind
  /** what api.listCommands answered; empty while it loads */
  commands: SlashCommand[]
  onClose: () => void
  onAdd: () => void
}

/** The small window above the message box. Esc or a click outside closes it. */
export function CommandPanel({ kind, source, project, agent, commands, onClose, onAdd }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    // capture: this Esc must not reach the composer, where it counts towards cancelling the thread
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      close.current()
    }
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close.current()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', outside, true)
    }
  }, [])

  const text = TEXT[kind]
  const loading = kind === 'skills' && commands.length === 0
  const list = panelList(kind, source, project, agent, commands)
  return (
    <div className="cmd-panel" role="dialog" aria-label={text.title} ref={box}>
      <header>
        <h3>{text.title}</h3>
        {!loading && list.items.length > 0 && <span className="cmd-panel-count">{list.items.length}</span>}
        <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">
          <X size={14} />
        </button>
      </header>
      <div className="cmd-panel-body">
        {list.note && <p className="cmd-panel-note">{list.note}</p>}
        {loading ? (
          <p className="cmd-panel-note">Carregando…</p>
        ) : list.items.length > 0 ? (
          <ul>
            {list.items.map((item) => (
              <li key={item.name}>
                <span className="cmd-panel-name">{item.name}</span>
                <span className="cmd-panel-origin">{item.origin}</span>
                {item.description && <span className="cmd-panel-desc" title={item.description}>{item.description}</span>}
              </li>
            ))}
          </ul>
        ) : (
          !list.note && <p className="cmd-panel-note">{text.empty}</p>
        )}
        {list.missing.length > 0 && (
          <div className="cmd-panel-out">
            <h4>Fora daqui</h4>
            {list.missing.map((m) => (
              <p key={m.name}>
                <strong>{m.name}</strong>: {m.why}
              </p>
            ))}
          </div>
        )}
      </div>
      {!loading && list.install && list.items.length === 0 && (
        <footer>
          <button type="button" className="primary-sm" onClick={onAdd}>
            <Plus size={13} /> {text.add}
          </button>
        </footer>
      )}
    </div>
  )
}

/** The "+" dialog behind the empty state; it outlives the window, which closes when it opens. */
export function PanelAddDialog({ kind, projectId, onClose }: { kind: PanelKind; projectId: string; onClose: () => void }) {
  return kind === 'mcps' ? <AddConnectorDialog onClose={onClose} /> : <AddPluginDialog tool={false} projectId={projectId} onClose={onClose} />
}

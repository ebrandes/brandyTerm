import { createElement, useRef, useState } from 'react'
import { FolderPlus, Laptop, MessageCircle, Plus } from 'lucide-react'
import type { AccountsState, Project } from '../types'
import type { MemoryView } from '../../../shared/memory-admit.ts'
import type { SectionId } from '../../../shared/drawer-sections.ts'
import type { RailItem } from '../rail-items'
import type { Drawer } from '../useDrawer'
import { RailButton } from './RailButton'
import { RailProject } from './RailProject'
import { RailFoot } from './RailFoot'
import { ProjectContextMenu, type MenuItem } from './ProjectContextMenu'
import type { ProjectAsk } from './project-menu-items'
import './rail.css'

interface Props {
  items: RailItem[]
  /** paired machines online now: "+" then asks where the folder is */
  remotes: { id: string; name: string }[]
  generalActive: boolean
  /** the project shown; empty while the general chat is open */
  activeId: string
  /** projectId -> ISO time the project was last open */
  lastSeen?: Record<string, string>
  onGeneral: () => void
  onSelect: (id: string) => void
  /** machineId: a folder of that paired machine; none: this machine's own dialog */
  onOpen: (machineId?: string) => void
  onAsk: (kind: ProjectAsk, id: string) => void
  onSettings: () => void
  drawer: Drawer
  attention: SectionId[]
  applyCount: number
  account?: AccountsState
  memory?: MemoryView
  projects: Project[]
}

/** The 64 px column at the left: general chat, one icon per project (grouped by machine), "+" and a fixed foot. */
export function Rail({ items, remotes, generalActive, activeId, lastSeen, onGeneral, onSelect, onOpen, onAsk, onSettings, drawer, attention, applyCount, account, memory, projects }: Props) {
  const [where, setWhere] = useState<{ x: number; y: number } | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const openAdd = () => {
    if (!remotes.length) return onOpen()
    const r = add.current?.getBoundingClientRect()
    if (r) setWhere({ x: r.right + 8, y: r.top })
  }
  const choices: MenuItem[] = [
    { id: 'local', label: 'Nesta máquina', icon: createElement(FolderPlus, { size: 14 }), run: () => onOpen() },
    ...remotes.map((m) => ({ id: m.id, label: `Em ${m.name}`, icon: createElement(Laptop, { size: 14 }), run: () => onOpen(m.id) }))
  ]
  return (
    <nav className="rail" aria-label="Projetos">
      <div className="rail-lights" />
      <div className="rail-top">
        <div className={`rail-proj rail-general${generalActive ? ' active' : ''}`}>
          <span className="rail-pill" aria-hidden />
          <RailButton label="Chat geral" onClick={onGeneral} aria-current={generalActive ? 'page' : undefined}>
            <MessageCircle size={20} aria-hidden />
          </RailButton>
        </div>
        <div className="rail-divider" />
      </div>
      <div className="rail-list">
        {items.map((it) => it.kind === 'machine' ? (
          <div key={`m:${it.id}`} className="rail-machine" title={it.tip} role="separator" aria-label={it.tip}>
            <span /><Laptop size={12} aria-hidden /><span />
          </div>
        ) : (
          <RailProject
            key={it.project.id}
            project={it.project}
            tip={it.tip}
            active={it.project.id === activeId}
            lastSeen={lastSeen?.[it.project.id]}
            onSelect={onSelect}
            onAsk={onAsk}
          />
        ))}
        <RailButton ref={add} className="rail-add" label="Abrir pasta como projeto" onClick={openAdd} aria-haspopup={remotes.length ? 'menu' : undefined}>
          <Plus size={16} aria-hidden />
        </RailButton>
      </div>
      <RailFoot drawer={drawer} attention={attention} applyCount={applyCount} account={account} memory={memory} projects={projects} onSettings={onSettings} />
      {where && (
        <ProjectContextMenu
          x={where.x}
          y={where.y}
          label="Abrir pasta"
          items={choices}
          onClose={(refocus) => {
            setWhere(null)
            if (refocus) add.current?.focus()
          }}
        />
      )}
    </nav>
  )
}

import { memo, useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { Project } from '../types'
import { projectLook } from '../project-look.ts'
import { ProjectIcon } from './ProjectIcon'
import { ProjectStatusDot } from './ProjectStatusDot'
import { ProjectContextMenu } from './ProjectContextMenu'
import { RailButton } from './RailButton'
import { RailRename } from './RailRename'
import { projectMenuItems, type ProjectAsk } from './project-menu-items'
import { busyReason } from '../../../shared/project-busy.ts'
import { copyablePath, folderOs } from '../../../shared/project-menu-labels.ts'
import { errorText, report, showNotice } from '../notice'
import { api } from '../api'

interface Props {
  project: Project
  /** tooltip: name, machine when there is more than one, "demo" */
  tip: string
  active: boolean
  lastSeen?: string
  onSelect: (id: string) => void
  /** opens a confirmation (App owns the dialogs) */
  onAsk: (kind: ProjectAsk, id: string) => void
}

const failed = (r: { ok: boolean; error?: string } | undefined) => {
  if (r && !r.ok) showNotice(r.error ?? 'Não deu para concluir a ação.')
}

/** A project in the rail: click opens it; right-click, Shift+F10 or the menu key opens its actions; F2 renames. */
function Tile({ project: p, tip, active, lastSeen, onSelect, onAsk }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState(false)
  const main = useRef<HTMLButtonElement>(null)

  const openBeside = () => {
    const r = main.current?.getBoundingClientRect()
    if (r) setMenu({ x: r.right + 8, y: r.top })
  }
  const closeMenu = useCallback((refocus: boolean) => {
    setMenu(null)
    if (refocus) main.current?.focus()
  }, [])
  const stopRename = useCallback((refocus: boolean) => {
    setRenaming(false)
    if (refocus) requestAnimationFrame(() => main.current?.focus())
  }, [])

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    // the menu key arrives as a contextmenu event at 0,0: open beside the icon instead
    if (e.clientX === 0 && e.clientY === 0) openBeside()
    else setMenu({ x: e.clientX, y: e.clientY })
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      e.preventDefault()
      openBeside()
    } else if (e.key === 'F2') {
      e.preventDefault()
      setRenaming(true)
    }
  }

  const items = projectMenuItems(p, {
    rename: () => setRenaming(true),
    ask: (kind) => onAsk(kind, p.id),
    archive: () => void api.setProjectArchived({ projectId: p.id, archived: true }).then(failed, report),
    allowAll: (on) => void api.setProjectAllowAll({ projectId: p.id, on }).then(failed, report),
    reveal: () => void api.revealProject({ projectId: p.id }).then(failed, report),
    copy: () => void api.term.writeClipboard(copyablePath(p.path ?? '', folderOs(p.machine, api.platform)))
      .then(() => showNotice('Caminho copiado.', 'ok'), (e) => showNotice(errorText(e))),
    platform: api.platform
  })
  const color = `var(--proj-${projectLook(p.id).color})`
  const offline = p.machine ? !p.machine.online : false

  return (
    <div className={`rail-proj${active ? ' active' : ''}${offline ? ' offline' : ''}`} style={{ ['--tint' as string]: color }}>
      <span className="rail-pill" aria-hidden />
      <RailButton
        ref={main}
        className={`rail-tile${menu ? ' menu-open' : ''}`}
        label={p.name}
        tip={p.allowAll ? `${tip} · Permitir tudo` : tip}
        onClick={() => onSelect(p.id)}
        onKeyDown={onKeyDown}
        onContextMenu={renaming ? undefined : onContextMenu}
        aria-current={active ? 'page' : undefined}
        aria-haspopup="menu"
        aria-expanded={!!menu}
      >
        <ProjectIcon id={p.id} size={19} />
        <span className="rail-status"><ProjectStatusDot project={p} lastSeen={lastSeen} selected={active} /></span>
        {p.allowAll && (
          <span className="rail-allow" role="img" aria-label="Permitindo tudo">
            <ShieldCheck size={11} aria-hidden />
          </span>
        )}
      </RailButton>
      {renaming && <RailRename project={p} anchor={main.current} onDone={stopRename} />}
      {menu && (
        <ProjectContextMenu x={menu.x} y={menu.y} label={`Ações de ${p.name}`} items={items} note={busyReason(p)} onClose={closeMenu} />
      )}
    </div>
  )
}

export const RailProject = memo(Tile)

import { useEffect, useState, type ReactNode } from 'react'
import { AppWindow, Copy, ExternalLink, Eye, FolderOpen, Globe } from 'lucide-react'
import type { ResolvedPath } from '../../../shared/file-links.ts'
import { api } from '../api'
import { closeArtifact, showArtifact } from '../artifacts'
import { openInBrowser } from '../browser-links'
import { fileMenu, linkTarget, NOT_FOUND, type FileMenuEntry } from '../file-link-actions'
import { blockTargets } from '../viewer-block'
import { report } from '../notice'
import { openRemoteFile } from '../remote/remote-view-store'
import { LinkShell } from './LinkShell'
import type { MenuItem } from './ProjectContextMenu'
import './message-links.css'

const copy = (text: string) => void navigator.clipboard.writeText(text).catch(report)

const ERROR_MS = 6000

/** the link's own error, shown beside it until the next action or a few seconds */
function useLinkError() {
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(null), ERROR_MS)
    return () => clearTimeout(timer)
  }, [error])
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  return {
    error,
    show: setError,
    copy: (text: string) => {
      setError(null)
      void navigator.clipboard.writeText(text).catch(fail)
    },
    /** the main process answers { ok: false, error } when it refuses */
    ask: (action: () => Promise<{ ok: boolean; error?: string }>) => {
      setError(null)
      void action().then((r) => { if (!r.ok) setError(r.error ?? 'Não foi possível abrir.') }).catch(fail)
    }
  }
}

const ICONS: Record<FileMenuEntry['id'], ReactNode> = {
  view: <Eye size={14} />,
  reveal: <FolderOpen size={14} />,
  open: <AppWindow size={14} />,
  copy: <Copy size={14} />
}

const menuItems = (entries: FileMenuEntry[], run: Record<FileMenuEntry['id'], () => void>): MenuItem[] =>
  entries.map((e) => ({ ...e, icon: ICONS[e.id], run: run[e.id] }))

/** a file or folder named in a message, already confirmed on disk */
export function FileLink({ projectId, target, children }: { projectId: string; target: ResolvedPath; children: ReactNode }) {
  const machineId = target.remote?.machineId
  const blocked = target.remote?.blocked
  if (blocked) return <BlockedFileLink path={target.path} reason={blocked}>{children}</BlockedFileLink>
  if (machineId) return <RemoteFileLink machineId={machineId} path={target.path}>{children}</RemoteFileLink>
  return <LocalFileLink projectId={projectId} target={target}>{children}</LocalFileLink>
}

/** a file on a paired machine: viewed from there, never opened or revealed here */
function RemoteFileLink({ machineId, path, children }: { machineId: string; path: string; children: ReactNode }) {
  const link = useLinkError()
  const view = () => openRemoteFile({ machineId, path })
  return (
    <LinkShell
      className="file-link"
      title={path}
      label="Ações do arquivo"
      error={link.error}
      items={(): MenuItem[] => [
        { id: 'view', label: 'Ver da outra máquina', icon: <Eye size={14} />, run: view },
        { id: 'copy', label: 'Copiar caminho', icon: <Copy size={14} />, separated: true, run: () => link.copy(path) }
      ]}
      onActivate={view}
    >
      {children}
    </LinkShell>
  )
}

function LocalFileLink({ projectId, target, children }: { projectId: string; target: ResolvedPath; children: ReactNode }) {
  const link = useLinkError()
  const shown = linkTarget(projectId, target)
  // a click always previews here; opening outside the app is the menu's "Abrir"
  const view = (anchor: HTMLElement | null) => showArtifact(shown, blockTargets(anchor))
  const run = (anchor: HTMLElement | null) => ({
    view: () => view(anchor),
    open: () => link.ask(() => api.files.open(target.path)),
    reveal: () => link.ask(() => api.files.reveal(target.path)),
    copy: () => link.copy(target.path)
  })
  return (
    <LinkShell
      className="file-link"
      title={target.path}
      label="Ações do arquivo"
      error={link.error}
      view={target.kind === 'file' ? JSON.stringify(shown) : undefined}
      items={(anchor) => menuItems(fileMenu(target), run(anchor))}
      onActivate={(_, anchor) => view(anchor)}
    >
      {children}
    </LinkShell>
  )
}

/** a path that names nothing on disk: marked, and it says so beside itself */
export function MissingFileLink({ path, children }: { path: string; children: ReactNode }) {
  const link = useLinkError()
  const tell = () => link.show(`${NOT_FOUND}: ${path}`)
  return (
    <LinkShell
      className="file-link missing"
      title={NOT_FOUND}
      label="Ações do arquivo"
      error={link.error}
      items={() => menuItems(fileMenu(null), { view: tell, open: tell, reveal: tell, copy: () => link.copy(path) })}
      onActivate={tell}
    >
      {children}
    </LinkShell>
  )
}

/** a path on another machine that is never sent here: it says why, instead of passing for a missing file */
function BlockedFileLink({ path, reason, children }: { path: string; reason: string; children: ReactNode }) {
  const link = useLinkError()
  const tell = () => link.show(reason)
  return (
    <LinkShell
      className="file-link blocked"
      title={reason}
      label="Ações do arquivo"
      error={link.error}
      items={(): MenuItem[] => [
        { id: 'why', label: 'Por que não abre?', icon: <Eye size={14} />, run: tell },
        { id: 'copy', label: 'Copiar caminho', icon: <Copy size={14} />, separated: true, run: () => link.copy(path) }
      ]}
      onActivate={tell}
    >
      {children}
    </LinkShell>
  )
}

/** an http(s) address: the internal browser; with ⌘/Ctrl, the default one */
export function WebLink({ href, children }: { href: string; children: ReactNode }) {
  const outside = (url: string) => void window.open(url, '_blank', 'noreferrer')
  const inside = () => {
    // the viewer would cover the browser panel
    closeArtifact()
    void openInBrowser(href, api.browser, outside).catch(report)
  }
  const items = (): MenuItem[] => [
    { id: 'inside', label: 'Abrir no navegador interno', icon: <Globe size={14} />, run: inside },
    { id: 'outside', label: 'Abrir no navegador padrão', icon: <ExternalLink size={14} />, run: () => outside(href) },
    { id: 'copy', label: 'Copiar link', icon: <Copy size={14} />, separated: true, run: () => copy(href) }
  ]
  return (
    <LinkShell
      className="web-link"
      title={href}
      label="Ações do link"
      items={items}
      onActivate={(e) => (e.metaKey || e.ctrlKey ? outside(href) : inside())}
    >
      {children}
    </LinkShell>
  )
}

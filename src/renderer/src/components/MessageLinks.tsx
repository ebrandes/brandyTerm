import type { ReactNode } from 'react'
import { AppWindow, Copy, ExternalLink, Eye, FolderOpen, Globe } from 'lucide-react'
import type { ResolvedPath } from '../../../shared/file-links.ts'
import { api } from '../api'
import { closeArtifact, showArtifact } from '../artifacts'
import { openInBrowser } from '../browser-links'
import { clickAction, revealLabel } from '../file-link-actions'
import { report } from '../notice'
import { openRemoteFile } from '../remote/remote-view-store'
import { LinkShell } from './LinkShell'
import type { MenuItem } from './ProjectContextMenu'
import './message-links.css'

const copy = (text: string) => void navigator.clipboard.writeText(text).catch(report)

/** the main process answers { ok: false, error } when it refuses */
const ask = (action: Promise<{ ok: boolean; error?: string }>) =>
  void action.then((r) => { if (!r.ok) report(r.error ?? 'Não foi possível abrir.') }).catch(report)

/** a file or folder named in a message, already confirmed on disk */
export function FileLink({ projectId, target, children }: { projectId: string; target: ResolvedPath; children: ReactNode }) {
  const machineId = target.remote?.machineId
  if (machineId) return <RemoteFileLink machineId={machineId} path={target.path}>{children}</RemoteFileLink>
  return <LocalFileLink projectId={projectId} target={target}>{children}</LocalFileLink>
}

/** a file on a paired machine: viewed from there, never opened or revealed here */
function RemoteFileLink({ machineId, path, children }: { machineId: string; path: string; children: ReactNode }) {
  const view = () => openRemoteFile({ machineId, path })
  return (
    <LinkShell
      className="file-link"
      title={path}
      label="Ações do arquivo"
      items={(): MenuItem[] => [
        { id: 'view', label: 'Ver da outra máquina', icon: <Eye size={14} />, run: view },
        { id: 'copy', label: 'Copiar caminho', icon: <Copy size={14} />, separated: true, run: () => copy(path) }
      ]}
      onActivate={view}
    >
      {children}
    </LinkShell>
  )
}

function LocalFileLink({ projectId, target, children }: { projectId: string; target: ResolvedPath; children: ReactNode }) {
  const action = clickAction(target)
  const view = () => showArtifact({ projectId, path: target.rel! })
  const open = () => ask(api.files.open(target.path))
  const reveal = () => ask(api.files.reveal(target.path))
  const items = (): MenuItem[] => [
    ...(action === 'viewer' ? [{ id: 'view', label: 'Abrir no BrandyTerm', icon: <Eye size={14} />, run: view }] : []),
    {
      id: 'open',
      label: 'Abrir no app padrão',
      icon: <AppWindow size={14} />,
      disabled: target.canOpen ? null : 'Programas, scripts e tipos desconhecidos não são abertos pelo app.',
      run: open
    },
    { id: 'reveal', label: revealLabel(api.platform), icon: <FolderOpen size={14} />, run: reveal },
    { id: 'copy', label: 'Copiar caminho', icon: <Copy size={14} />, separated: true, run: () => copy(target.path) }
  ]
  return (
    <LinkShell
      className="file-link"
      title={target.path}
      label="Ações do arquivo"
      items={items}
      onActivate={() => ({ viewer: view, open, reveal })[action]()}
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

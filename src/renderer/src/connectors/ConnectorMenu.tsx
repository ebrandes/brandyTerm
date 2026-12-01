import { CircleCheck, CircleOff, FileText, Globe, PlugZap, Settings2, Trash2 } from 'lucide-react'
import type { ScopeChoice } from '../../../shared/connector-scope-menu.ts'
import { ProjectContextMenu, type MenuItem } from '../components/ProjectContextMenu'

interface MenuProps {
  name: string
  at: { x: number; y: number }
  testing: boolean
  /** the connector's error, shown under the items */
  error?: string | null
  scope: ScopeChoice[]
  onScope: (patch: ScopeChoice['patch']) => void
  onConfigure: () => void
  onTest: () => void
  onLogs: () => void
  onRemove: () => void
  onClose: (refocus: boolean) => void
}

/** A connector's actions (right-click, "⋯", Shift+F10 or the menu key): the project menu's look and keys. */
export function ConnectorMenu({ name, at, testing, error, scope, onScope, onConfigure, onTest, onLogs, onRemove, onClose }: MenuProps) {
  const icon = (s: ScopeChoice) => (s.id === 'everywhere' ? <Globe size={14} /> : s.on ? <CircleCheck size={14} /> : <CircleOff size={14} />)
  const items: MenuItem[] = [
    ...scope.map((s) => ({ id: `scope-${s.id}`, label: s.label, icon: icon(s), run: () => onScope(s.patch) })),
    { id: 'configure', label: 'Configurar', icon: <Settings2 size={14} />, separated: scope.length > 0, run: onConfigure },
    {
      id: 'test', label: testing ? 'Testando…' : 'Testar', icon: <PlugZap size={14} />,
      disabled: testing ? 'Um teste já está em andamento.' : null, run: onTest
    },
    { id: 'logs', label: 'Ver logs', icon: <FileText size={14} />, run: onLogs },
    { id: 'remove', label: 'Remover…', icon: <Trash2 size={14} />, danger: true, separated: true, run: onRemove }
  ]
  return <ProjectContextMenu x={at.x} y={at.y} label={`Ações de ${name}`} items={items} note={error} onClose={onClose} />
}

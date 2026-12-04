import { GitMerge, Menu, Settings } from 'lucide-react'
import type { AccountsState, Project } from '../types'
import type { MemoryView } from '../../../shared/memory-admit.ts'
import { RailMemory } from './RailMemory'
import { SECTIONS, type SectionId } from '../../../shared/drawer-sections.ts'
import { accountView } from '../account-view'
import type { Drawer } from '../useDrawer'
import { RailButton } from './RailButton'
import { UsageRing } from './AccountsPanel'

interface Props {
  drawer: Drawer
  /** drawer sections that need a look: a dot on the menu button */
  attention: SectionId[]
  /** items waiting in the apply queue; the button shows only with some */
  applyCount: number
  account?: AccountsState
  /** this machine's memory while a thread is alive; the projects name the threads (and carry the paired machines' memory) */
  memory?: MemoryView
  projects: Project[]
  onSettings: () => void
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const label = (id: SectionId) => SECTIONS.find((s) => s.id === id)?.label ?? id

/** The rail's fixed foot: memory per machine, apply queue, menu (drawer), settings and the account's weekly ring. */
export function RailFoot({ drawer, attention, applyCount, account, memory, projects, onSettings }: Props) {
  const current = account?.list.find((a) => a.id === account.activeId) ?? account?.list[0]
  const week = current && account ? accountView(current, account.list, Date.now()).week : undefined
  const queueText = `Fila de aplicar · ${plural(applyCount, 'item', 'itens')}`
  const menuTip = attention.length
    ? `Menu · pedem atenção: ${attention.map(label).join(', ')}`
    : 'Menu'
  return (
    <div className="rail-foot">
      <RailMemory memory={memory} projects={projects} />
      {applyCount > 0 && (
        <RailButton label={queueText} onClick={() => drawer.open('fila')}>
          <GitMerge size={18} aria-hidden />
          <span className="rail-count" aria-hidden>{applyCount}</span>
        </RailButton>
      )}
      <RailButton
        label="Menu"
        tip={menuTip}
        className={drawer.section ? 'on' : undefined}
        aria-expanded={!!drawer.section}
        onClick={drawer.toggle}
      >
        <Menu size={18} aria-hidden />
        {attention.length > 0 && <span className="rail-dot" aria-hidden />}
      </RailButton>
      <RailButton label="Configurações" onClick={onSettings}>
        <Settings size={18} aria-hidden />
      </RailButton>
      {current && (
        <RailButton
          label={week === undefined ? `Conta: ${current.label}` : `Conta: ${current.label}, ${week}% da semana`}
          tip={week === undefined ? `${current.label} · uso desconhecido` : `${current.label} · ${week}% da semana`}
          className="rail-account"
          onClick={() => drawer.open('conta')}
        >
          <UsageRing value={week} size={30} />
          <span className="rail-initial" aria-hidden>{current.label.trim().charAt(0).toUpperCase()}</span>
        </RailButton>
      )}
    </div>
  )
}

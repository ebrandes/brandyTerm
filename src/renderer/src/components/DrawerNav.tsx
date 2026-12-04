import { Archive, Bot, GitMerge, Plug, Puzzle, Smartphone, Sparkles, User, Wrench, type LucideIcon } from 'lucide-react'
import { SECTIONS, type SectionId } from '../../../shared/drawer-sections.ts'
import { Logo } from './Logo'
import { VersionBadge } from './VersionBadge'

export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  agentes: Bot,
  conectores: Plug,
  skills: Sparkles,
  plugins: Puzzle,
  ferramentas: Wrench,
  fila: GitMerge,
  arquivados: Archive,
  remoto: Smartphone,
  conta: User
}

interface Props {
  section: SectionId
  /** sections that need a look (orange dot) */
  flagged: SectionId[]
  /** items waiting in the apply queue */
  queue: number
  onPick: (id: SectionId) => void
}

/** The drawer's left column: logo and version, then the sections grouped as Catálogo, Trabalho and Sistema. */
export function DrawerNav({ section, flagged, queue, onPick }: Props) {
  return (
    <nav className="drawer-nav" aria-label="Seções">
      <div className="brand-row drawer-brand">
        <Logo className="brand" />
        <VersionBadge />
      </div>
      {SECTIONS.map((s, i) => {
        const Icon = SECTION_ICONS[s.id]
        const warn = flagged.includes(s.id)
        const count = s.id === 'fila' && queue > 0 ? queue : undefined
        return (
          <div key={s.id} className="drawer-nav-item">
            {s.group !== SECTIONS[i - 1]?.group && <div className="drawer-group">{s.group}</div>}
            <button
              className={`drawer-sec${s.id === section ? ' active' : ''}`}
              aria-current={s.id === section ? 'page' : undefined}
              onClick={() => onPick(s.id)}
              title={warn ? `${s.label}: pede atenção` : s.label}
            >
              <Icon size={15} aria-hidden />
              <span className="drawer-sec-label">{s.label}</span>
              {warn && <span className="drawer-dot" role="img" aria-label="pede atenção" />}
              {count !== undefined && <span className="drawer-count" aria-label={`${count} na fila`}>{count}</span>}
            </button>
          </div>
        )
      })}
    </nav>
  )
}

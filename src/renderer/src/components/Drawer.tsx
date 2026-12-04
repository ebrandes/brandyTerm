import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKey, type RefObject } from 'react'
import { Search } from 'lucide-react'
import type { AppState, Project } from '../types'
import { SECTIONS, type SectionId } from '../../../shared/drawer-sections.ts'
import type { RemoteStatus } from '../../../shared/remote/status.ts'
import type { Drawer as DrawerControl } from '../useDrawer'
import { SideFlat } from './SideSection'
import { DrawerNav } from './DrawerNav'
import { DrawerPanel } from './DrawerPanel'
import './drawer.css'

interface Props {
  state: AppState
  /** the project shown (ignored while the general chat is open) */
  project: Project | undefined
  general: boolean
  drawer: DrawerControl
  /** sections that need a look (computed once in App, which also feeds the rail's dot) */
  flagged: SectionId[]
  /** the remote server's live status, asked for once in App */
  remote: RemoteStatus
}

/** The floating menu beside the rail: a column of sections and today's panels, one at a time. */
export function Drawer({ state, project, general, drawer, flagged, remote }: Props) {
  if (!drawer.section) return null
  return <OpenDrawer state={state} viewed={general ? undefined : project} section={drawer.section} drawer={drawer} flagged={flagged} remote={remote} />
}

/** Hides the `[data-row]` lines of `root` that do not contain `query`; follows rows added or rewritten later. */
function useRowFilter(root: RefObject<HTMLElement | null>, query: string, section: SectionId) {
  useEffect(() => {
    const box = root.current
    if (!box) return
    const q = query.trim().toLocaleLowerCase()
    const apply = () => box.querySelectorAll<HTMLElement>('[data-row]').forEach((row) => {
      row.hidden = !!q && !(row.textContent ?? '').toLocaleLowerCase().includes(q)
    })
    apply()
    const watch = new MutationObserver(apply)
    watch.observe(box, { childList: true, subtree: true, characterData: true })
    return () => watch.disconnect()
  }, [root, query, section])
}

interface OpenProps {
  state: AppState
  viewed?: Project
  section: SectionId
  drawer: DrawerControl
  flagged: SectionId[]
  remote: RemoteStatus
}

function OpenDrawer({ state, viewed, section, drawer, flagged, remote }: OpenProps) {
  const [query, setQuery] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const { close } = drawer
  // the panel's summary goes next to the title (SideSection portals it here)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const flat = useMemo(() => ({ summary: slot }), [slot])
  const label = SECTIONS.find((s) => s.id === section)?.label ?? ''

  // focus goes into the section on open and back where it was (the menu button) on close;
  // an open the app asked for (drawer.quiet) leaves the focus alone, e.g. in the composer
  const quietOpen = useRef(drawer.quiet)
  useEffect(() => {
    if (quietOpen.current) return
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    title.current?.focus()
    return () => back?.focus()
  }, [])
  useEffect(() => setQuery(''), [section])
  useRowFilter(body, query, section)

  // Esc closes, unless something inside took it (preventDefault), a dialog is on top or an input method is composing
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])

  // the first Esc in the search clears it; the next one closes the drawer
  const searchKey = (e: ReactKey<HTMLInputElement>) => {
    if (e.key !== 'Escape' || !query) return
    e.preventDefault()
    setQuery('')
  }

  return (
    <>
      <button className="drawer-veil" aria-label="Fechar o menu" tabIndex={-1} onClick={close} />
      <section className="drawer" aria-label="Menu">
        <DrawerNav
          section={section}
          flagged={flagged}
          queue={state.applyQueue?.items.length ?? 0}
          onPick={drawer.open}
        />
        <div className="drawer-main">
          <div className="drawer-head">
            <h2 className="drawer-title" ref={title} tabIndex={-1}>{label}</h2>
            <span className="drawer-summary" ref={setSlot} />
          </div>
          <label className="drawer-search">
            <Search size={14} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={searchKey}
              placeholder={`Buscar em ${label}…`}
              aria-label={`Buscar em ${label}`}
            />
          </label>
          <div className="drawer-body" ref={body}>
            <SideFlat.Provider value={flat}>
              <DrawerPanel key={section} section={section} state={state} viewed={viewed} remote={remote} />
            </SideFlat.Provider>
          </div>
        </div>
      </section>
    </>
  )
}

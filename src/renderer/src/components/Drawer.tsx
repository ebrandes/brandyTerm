import { useEffect, useRef, useState, type RefObject } from 'react'
import { Search } from 'lucide-react'
import type { AppState, Project } from '../types'
import { SECTIONS, type SectionId } from '../../../shared/drawer-sections.ts'
import { DEFAULT_REMOTE } from '../../../shared/remote/remote-settings.ts'
import { attention } from '../drawer-attention'
import { useRemoteStatus } from '../remote/useRemoteStatus'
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
}

/** The floating menu beside the rail: a column of sections and today's panels, one at a time. */
export function Drawer({ state, project, general, drawer }: Props) {
  if (!drawer.section) return null
  return <OpenDrawer state={state} viewed={general ? undefined : project} section={drawer.section} drawer={drawer} />
}

/** Hides the `[data-row]` lines of `root` that do not contain `query`; follows rows added later. */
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
    watch.observe(box, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [root, query, section])
}

function OpenDrawer({ state, viewed, section, drawer }: { state: AppState; viewed?: Project; section: SectionId; drawer: DrawerControl }) {
  const remote = { ...DEFAULT_REMOTE, ...state.settings?.remote }
  // the server's live status is not in AppState: asked for here, as the remote panel does
  const status = useRemoteStatus(remote.enabled, remote.port)
  const [query, setQuery] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const { close } = drawer
  const label = SECTIONS.find((s) => s.id === section)?.label ?? ''

  // focus goes into the section on open and back where it was (the menu button) on close
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    title.current?.focus()
    return () => back?.focus()
  }, [])
  useEffect(() => setQuery(''), [section])
  useRowFilter(body, query, section)

  // Esc closes, unless a dialog opened from a panel is on top (it takes its own Esc)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])

  return (
    <>
      <button className="drawer-veil" aria-label="Fechar o menu" tabIndex={-1} onClick={close} />
      <section className="drawer" aria-label="Menu">
        <DrawerNav section={section} flagged={attention(state, status)} queue={state.applyQueue?.items.length ?? 0} onPick={drawer.open} />
        <div className="drawer-main">
          <h2 className="drawer-title" ref={title} tabIndex={-1}>{label}</h2>
          <label className="drawer-search">
            <Search size={14} aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Buscar em ${label}…`} aria-label={`Buscar em ${label}`} />
          </label>
          <div className="drawer-body" ref={body}>
            <SideFlat.Provider value={true}>
              <DrawerPanel key={section} section={section} state={state} viewed={viewed} />
            </SideFlat.Provider>
          </div>
        </div>
      </section>
    </>
  )
}

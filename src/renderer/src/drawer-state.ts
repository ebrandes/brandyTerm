// The drawer's open section and the last one shown (remembered in localStorage). Pure.
import { isSection, type SectionId } from '../../shared/drawer-sections.ts'
import type { KeyStore } from './side-state.ts'

export const DRAWER_KEY = 'brandy:drawer-section'
const FIRST: SectionId = 'agentes'

export interface DrawerState {
  /** the section on screen; null while the drawer is closed */
  section: SectionId | null
  /** where the drawer reopens */
  last: SectionId
  /** opened by the app, not the user: the drawer leaves the focus where it is */
  quiet?: boolean
}

/** `notify` is the app asking for a look (a connector login): it opens a closed drawer and never switches an open one */
export type DrawerAction = { type: 'open'; id?: SectionId } | { type: 'notify'; id: SectionId } | { type: 'close' } | { type: 'toggle' }

export function next(s: DrawerState, a: DrawerAction): DrawerState {
  if (a.type === 'notify') return s.section ? s : { section: a.id, last: a.id, quiet: true }
  if (a.type === 'close' || (a.type === 'toggle' && s.section)) return { section: null, last: s.last }
  const id = (a.type === 'open' && a.id) || s.last
  return { section: id, last: id }
}

export function readLast(store: KeyStore | undefined): SectionId {
  try {
    const v = store?.getItem(DRAWER_KEY)
    return isSection(v) ? v : FIRST
  } catch {
    return FIRST
  }
}

export function writeLast(store: KeyStore | undefined, id: SectionId): void {
  try {
    store?.setItem(DRAWER_KEY, id)
  } catch {
    /* storage full or disabled: the drawer just reopens on the first section */
  }
}

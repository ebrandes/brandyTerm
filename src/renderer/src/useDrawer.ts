import { useCallback, useEffect, useMemo, useReducer } from 'react'
import type { SectionId } from '../../shared/drawer-sections.ts'
import { next, readLast, writeLast } from './drawer-state'

const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage)

export interface Drawer {
  /** the section on screen; null while closed */
  section: SectionId | null
  /** opens on `id`, or on the last section shown */
  open(id?: SectionId): void
  /** the app asks for a look: opens a closed drawer on `id` without taking the focus; an open drawer stays as it is */
  notify(id: SectionId): void
  /** true when the app (not the user) opened the drawer */
  quiet: boolean
  close(): void
  toggle(): void
}

/** The drawer's open state; the last section shown survives a restart. */
export function useDrawer(): Drawer {
  const [state, dispatch] = useReducer(next, undefined, () => ({ section: null, last: readLast(store()) }))
  useEffect(() => writeLast(store(), state.last), [state.last])
  const open = useCallback((id?: SectionId) => dispatch({ type: 'open', id }), [])
  const notify = useCallback((id: SectionId) => dispatch({ type: 'notify', id }), [])
  const close = useCallback(() => dispatch({ type: 'close' }), [])
  const toggle = useCallback(() => dispatch({ type: 'toggle' }), [])
  const quiet = !!state.quiet
  return useMemo(
    () => ({ section: state.section, quiet, open, notify, close, toggle }),
    [state.section, quiet, open, notify, close, toggle]
  )
}

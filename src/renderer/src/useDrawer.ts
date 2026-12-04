import { useCallback, useEffect, useMemo, useReducer } from 'react'
import type { SectionId } from '../../shared/drawer-sections.ts'
import { next, readLast, writeLast } from './drawer-state'

const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage)

export interface Drawer {
  /** the section on screen; null while closed */
  section: SectionId | null
  /** opens on `id`, or on the last section shown */
  open(id?: SectionId): void
  close(): void
  toggle(): void
}

/** The drawer's open state; the last section shown survives a restart. */
export function useDrawer(): Drawer {
  const [state, dispatch] = useReducer(next, undefined, () => ({ section: null, last: readLast(store()) }))
  useEffect(() => writeLast(store(), state.last), [state.last])
  const open = useCallback((id?: SectionId) => dispatch({ type: 'open', id }), [])
  const close = useCallback(() => dispatch({ type: 'close' }), [])
  const toggle = useCallback(() => dispatch({ type: 'toggle' }), [])
  return useMemo(() => ({ section: state.section, open, close, toggle }), [state.section, open, close, toggle])
}

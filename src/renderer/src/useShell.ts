import { useEffect, useRef } from 'react'
import type { AppState } from './types'
import type { SectionId } from '../../shared/drawer-sections.ts'
import type { RemoteStatus } from '../../shared/remote/status.ts'
import { DEFAULT_REMOTE } from '../../shared/remote/remote-settings.ts'
import { attention } from './drawer-attention'
import { useRemoteStatus } from './remote/useRemoteStatus'
import { useDrawer, type Drawer } from './useDrawer'

export interface Shell {
  drawer: Drawer
  /** the remote server's live status: asked for here only, then shared by the rail, the drawer and its panel */
  remote: RemoteStatus
  /** drawer sections that need a look (the rail's dot, the drawer's column) */
  flagged: SectionId[]
}

/** What the rail and the drawer share: the drawer's state, the remote status and the attention summary. */
export function useShell(state: AppState | null): Shell {
  const drawer = useDrawer()
  const settings = { ...DEFAULT_REMOTE, ...state?.settings?.remote }
  const remote = useRemoteStatus(settings.enabled, settings.port)
  const flagged = state ? attention(state, remote) : []

  // a new connector login opens "Conectores" once, without taking the focus and never over another open section;
  // the count going down (login done) opens nothing
  const logins = state?.connectors?.logins.length ?? 0
  const seen = useRef(logins)
  const { notify } = drawer
  useEffect(() => {
    if (logins > seen.current) notify('conectores')
    seen.current = logins
  }, [logins, notify])

  return { drawer, remote, flagged }
}

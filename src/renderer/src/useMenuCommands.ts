import { useEffect, useRef } from 'react'
import type { SectionId } from '../../shared/drawer-sections.ts'
import type { MenuCommand } from '../../shared/menu-command.ts'
import { api } from './api'

export interface MenuHandlers {
  open(id: SectionId): void
  toggle(): void
  general(): void
  openFolder(): void
  settings(): void
}

/** Runs what the native menu (and its accelerators) asks for; the handlers are the same ones the rail uses. */
export function useMenuCommands(handlers: MenuHandlers): void {
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(
    () =>
      api.onMenu((c: MenuCommand) => {
        const h = ref.current
        if ('open' in c) h.open(c.open)
        else if ('toggle' in c) h.toggle()
        else if ('general' in c) h.general()
        else if ('openFolder' in c) h.openFolder()
        else h.settings()
      }),
    []
  )
}

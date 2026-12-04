import { useEffect, useRef } from 'react'
import type { SectionId } from '../../shared/drawer-sections.ts'
import type { MenuCommand } from '../../shared/menu-command.ts'
import { api } from './api'
import { blockedByModal, drawerToggleKey, insideTerminal, modalOpen } from './drawer-key'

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
        // under a modal the drawer would open behind it and take the focus away
        if (blockedByModal(c, modalOpen(document))) return
        if ('open' in c) h.open(c.open)
        else if ('toggle' in c) h.toggle()
        else if ('general' in c) h.general()
        else if ('openFolder' in c) h.openFolder()
        else h.settings()
      }),
    []
  )
  // outside macOS the menu shows Ctrl+B without registering it; a terminal keeps the key
  useEffect(() => {
    const mac = api.platform === 'darwin'
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !drawerToggleKey({ ...pick(e), inTerminal: insideTerminal(e.target) }, mac)) return
      e.preventDefault()
      if (modalOpen(document)) return
      ref.current.toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

const pick = ({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent) => ({ key, ctrlKey, metaKey, altKey, shiftKey })

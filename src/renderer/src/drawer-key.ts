// Ctrl+B and Ctrl+O outside macOS. The menu shows them but does not register them, so a terminal keeps
// them (tmux prefix, readline); anywhere else in the window the renderer runs the menu item. Pure.
import type { MenuCommand } from '../../shared/menu-command.ts'

interface Key {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  /** whether the key was typed inside a terminal (xterm) */
  inTerminal: boolean
}

/** plain Ctrl+<letter> off macOS and outside a terminal; on macOS the menu's ⌘ accelerator does it */
function plainCtrl(e: Key, mac: boolean, letter: string): boolean {
  if (mac || e.inTerminal) return false
  if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false
  return e.key.toLowerCase() === letter
}

/** Ctrl+B: show/hide the drawer */
export const drawerToggleKey = (e: Key, mac: boolean): boolean => plainCtrl(e, mac, 'b')

/** Ctrl+O: Abrir pasta… */
export const openFolderKey = (e: Key, mac: boolean): boolean => plainCtrl(e, mac, 'o')

/** the element a key event came from sits inside an xterm */
export const insideTerminal = (target: EventTarget | null): boolean =>
  !!(target as Element | null)?.closest?.('.xterm')

/** a modal dialog (board, settings, artifact, confirmations…) is on screen; the drawer is not one */
export const modalOpen = (doc: Pick<Document, 'querySelector'>): boolean =>
  !!doc.querySelector('[aria-modal="true"]')

/** the drawer would open under the modal and pull the focus out of it, so those commands wait */
export const blockedByModal = (c: MenuCommand, modal: boolean): boolean =>
  modal && ('open' in c || 'toggle' in c)

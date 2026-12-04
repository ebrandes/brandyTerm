// Ctrl+B outside macOS. The menu shows it but does not register it, so a terminal keeps it (tmux prefix,
// readline); anywhere else in the window it toggles the drawer. Pure.

interface Key {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  /** whether the key was typed inside a terminal (xterm) */
  inTerminal: boolean
}

/** On macOS the menu's ⌘B accelerator does it, so nothing here. */
export function drawerToggleKey(e: Key, mac: boolean): boolean {
  if (mac || e.inTerminal) return false
  if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false
  return e.key.toLowerCase() === 'b'
}

/** the element a key event came from sits inside an xterm */
export const insideTerminal = (target: EventTarget | null): boolean =>
  !!(target as Element | null)?.closest?.('.xterm')

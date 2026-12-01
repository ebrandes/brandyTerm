type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'metaKey' | 'altKey'>

/**
 * Which keys of a terminal belong to the clipboard; undefined means the program gets them.
 * macOS uses Cmd. Elsewhere it follows Windows Terminal: Ctrl+V pastes (with or without
 * Shift), and Ctrl+C copies a selection, so without one it still interrupts (SIGINT).
 */
export function clipboardAction(ev: Keys, hasSelection: boolean, mac: boolean): 'copy' | 'paste' | undefined {
  const key = ev.key.toLowerCase()
  if (key !== 'c' && key !== 'v') return undefined
  if (mac) {
    if (!ev.metaKey || ev.ctrlKey) return undefined
    return key === 'c' ? 'copy' : 'paste'
  }
  // Ctrl+Alt is AltGr on many keyboards: it types characters
  if (!ev.ctrlKey || ev.altKey || ev.metaKey) return undefined
  if (key === 'v') return 'paste'
  return ev.shiftKey || hasSelection ? 'copy' : undefined
}

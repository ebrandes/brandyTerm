// The internal browser's keyboard shortcuts: which keys it takes while it is in focus. Pure.

export type BrowserShortcut = 'reload' | 'hard-reload' | 'new-tab' | 'close-tab'

/** the fields of Electron's before-input-event that decide the route */
export interface KeyInput {
  type: string
  key: string
  meta: boolean
  control: boolean
  shift: boolean
  alt: boolean
  isAutoRepeat: boolean
}

function match(input: KeyInput, platform: string): BrowserShortcut | null {
  if (input.type !== 'keyDown' || input.alt) return null
  if (input.key === 'F5') return input.shift ? 'hard-reload' : 'reload'
  const mac = platform === 'darwin'
  if (!(mac ? input.meta : input.control) || (mac ? input.control : input.meta)) return null
  const k = input.key.toLowerCase()
  if (k === 'r') return input.shift ? 'hard-reload' : 'reload'
  if (input.shift) return null
  return k === 't' ? 'new-tab' : k === 'w' ? 'close-tab' : null
}

/**
 * null: the app keeps the key. 'swallow': nobody gets it — a held close-tab must not go on to close
 * the app window once the last tab is gone.
 */
export function createShortcutRouter(platform: string) {
  let closing = false
  return (input: KeyInput, browserFocused: boolean): BrowserShortcut | 'swallow' | null => {
    const found = match(input, platform)
    if (found === 'close-tab' && input.isAutoRepeat && closing) return 'swallow'
    if (input.type === 'keyDown') closing = browserFocused && found === 'close-tab'
    return browserFocused ? found : null
  }
}

export function shortcutLabel(platform: string | undefined, shortcut: BrowserShortcut): string {
  const mac = platform === 'darwin'
  const letter = { reload: 'R', 'hard-reload': 'R', 'new-tab': 'T', 'close-tab': 'W' }[shortcut]
  if (shortcut === 'hard-reload') return mac ? '⇧⌘R' : 'Ctrl+Shift+R'
  return mac ? `⌘${letter}` : `Ctrl+${letter}`
}

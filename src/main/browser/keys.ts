// Takes the browser's shortcuts before the page, and before the app menu (whose Reload would restart the interface).
import type { WebContents } from 'electron'
import type { BrowserShortcut, createShortcutRouter } from '../../shared/browser-shortcuts.ts'

export function watchKeys(
  wc: WebContents,
  route: ReturnType<typeof createShortcutRouter>,
  browserFocused: () => boolean,
  run: (shortcut: BrowserShortcut) => void
): void {
  wc.on('before-input-event', (event, input) => {
    const found = route(input, browserFocused())
    if (!found) return
    // also keeps the menu accelerator from firing
    event.preventDefault()
    // not from inside the event: the shortcut may destroy this very page
    if (found !== 'swallow') setImmediate(() => run(found))
  })
}

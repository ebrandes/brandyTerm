// What a page inside the internal browser may not do. Applied to every tab.
import type { BrowserWindowConstructorOptions, Session, WebContents } from 'electron'
import { desktopUserAgent, isWebUrl } from '../../shared/browser-devices.ts'

export const PARTITION = 'persist:brandy-browser'

/** no preload anywhere: pages never reach the app's IPC */
export const PAGE_PREFERENCES = {
  partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false
} as const

const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write'])

export function guardSession(s: Session): void {
  // popups and workers get it from the session
  s.setUserAgent(desktopUserAgent(process.platform, process.versions.chrome))
  s.setPermissionRequestHandler((_wc, permission, done) => done(ALLOWED.has(permission)))
  s.setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission))
}

/** `openTab` builds the tab a page asked for and returns its contents */
export function guardContents(wc: WebContents, openTab: (options: BrowserWindowConstructorOptions) => WebContents): void {
  const block = (e: { preventDefault(): void }, url: string) => {
    if (!isWebUrl(url)) e.preventDefault()
  }
  wc.on('will-navigate', block)
  wc.on('will-redirect', block)
  // target=_blank and window.open become tabs; createWindow keeps the link to the opener that sign-in flows use
  wc.setWindowOpenHandler(({ url }) => {
    if (!isWebUrl(url)) return { action: 'deny' }
    return {
      action: 'allow',
      outlivesOpener: true,
      overrideBrowserWindowOptions: { webPreferences: { ...PAGE_PREFERENCES } },
      createWindow: openTab
    }
  })
}

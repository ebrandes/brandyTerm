import type { BrowserWindow } from 'electron'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import { saveWindowTheme } from './window-theme.ts'

/** The renderer tells which theme is on: the window follows, now and when it is created again. */
export function registerWindowThemeIpc(deps: { file: string; getWin: () => BrowserWindow | null }): void {
  registry.add('window:set-theme', (id: unknown) => {
    const { window } = saveWindowTheme(deps.file, id)
    const win = deps.getWin()
    if (!win || win.isDestroyed()) return
    win.setBackgroundColor(window.background)
    if (process.platform !== 'darwin') {
      win.setTitleBarOverlay({ color: window.background, symbolColor: window.symbol, height: 40 })
    }
  }, ruleOf('window:set-theme'))
}

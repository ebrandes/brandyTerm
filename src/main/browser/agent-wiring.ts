// Plugs the threads' browser tools into the app: its threads, its window and its data folder.
import { app, nativeImage, type BrowserWindow } from 'electron'
import type { Engine } from '../engine.ts'
import type { GwHandler } from '../connectors/gateway-server.ts'
import { browserGateway } from './agent.ts'
import { removeShots, shotsDir, sweepShots } from './shots-dir.ts'
import type { BrowserPage } from './view.ts'

export function agentBrowser(deps: { engine: Engine; page: BrowserPage; getWin: () => BrowserWindow | null }): GwHandler {
  const userData = app.getPath('userData')
  const dir = shotsDir(userData, process.pid)
  sweepShots(userData, process.pid)
  app.once('before-quit', () => removeShots(dir))
  return browserGateway({
    browser: deps.page,
    findThread: (ref) => {
      const p = deps.engine.state.projects.find((x) => x.id === ref.projectId)
      const t = p?.threads.find((x) => x.id === ref.threadId)
      return p && t ? { p, t } : undefined
    },
    touch: () => deps.engine.touch(),
    reveal: () => {
      const win = deps.getWin()
      if (win && !win.isDestroyed()) win.webContents.send('browser:reveal')
    },
    shots: { dir, imageFrom: (png) => nativeImage.createFromBuffer(png) }
  })
}

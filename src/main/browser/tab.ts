// One tab of the internal browser: its WebContentsView, its load error and the emulation applied to it.
import { WebContentsView, type BrowserWindowConstructorOptions, type WebContents } from 'electron'
import type { DevicePreset } from '../../shared/browser-devices.ts'
import { desktopUserAgent } from '../../shared/browser-devices.ts'
import { identityOf } from '../../shared/browser-emulation.ts'
import { applyDevice, applyScreen } from './emulate.ts'
import { PAGE_PREFERENCES } from './guards.ts'

export class BrowserTab {
  readonly id: number
  readonly view: WebContentsView
  error: string | undefined
  /** opened by the user and still empty: the address bar takes the typing */
  fresh: boolean
  private device: DevicePreset | null = null
  private scale = 1
  /** emulation commands run one at a time, in the order asked */
  private queue: Promise<void> = Promise.resolve()
  private readonly changed: () => void

  /** `popup`: what Electron hands over for a page's window.open, which keeps it linked to its opener */
  constructor(changed: () => void, popup?: BrowserWindowConstructorOptions) {
    this.changed = changed
    this.fresh = !popup
    const adopted = (popup as { webContents?: WebContents } | undefined)?.webContents
    this.view = new WebContentsView({
      ...(adopted ? { webContents: adopted } : {}),
      webPreferences: { ...popup?.webPreferences, ...PAGE_PREFERENCES }
    })
    this.view.setBackgroundColor('#ffffff')
    const wc = this.view.webContents
    this.id = wc.id
    wc.setUserAgent(desktopUserAgent(process.platform, process.versions.chrome))
    wc.on('did-start-loading', changed)
    wc.on('did-stop-loading', changed)
    wc.on('did-navigate', () => {
      if (wc.getURL() !== 'about:blank') this.fresh = false
      changed()
    })
    wc.on('did-navigate-in-page', changed)
    wc.on('page-title-updated', changed)
    wc.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) this.error = undefined
    })
    wc.on('did-fail-load', (_e, code, description, _url, isMainFrame) => {
      // -3: the load was replaced by another one
      if (!isMainFrame || code === -3) return
      this.error = description || `erro ${code}`
      changed()
    })
    if (!popup) void wc.loadURL('about:blank')
  }

  contents(): WebContents | null {
    const wc = this.view.webContents
    return wc && !wc.isDestroyed() ? wc : null
  }

  url(): string {
    const url = this.contents()?.getURL() ?? ''
    return url === 'about:blank' ? '' : url
  }

  /** brings the page to this screen; does nothing when it is already there */
  emulate(device: DevicePreset | null, scale: number): Promise<void> {
    const same = JSON.stringify(device) === JSON.stringify(this.device)
    if (same && (!device || scale === this.scale)) return this.queue
    const reload = identityOf(device) !== identityOf(this.device)
    this.device = device
    this.scale = scale
    this.queue = this.queue.then(async () => {
      const wc = this.contents()
      if (!wc) return
      if (same && device) return applyScreen(wc, device, scale)
      await applyDevice(wc, device, scale)
      // the server and the page's scripts only see the new identity on a new load
      // (without the cache: a page kept for the previous identity must not come back)
      if (reload && /^https?:/.test(wc.getURL())) wc.reloadIgnoringCache()
    }).catch((e) => {
      this.error = `emulação falhou: ${e instanceof Error ? e.message : String(e)}`
      this.changed()
    })
    return this.queue
  }

  destroy(): void {
    this.contents()?.close()
  }
}

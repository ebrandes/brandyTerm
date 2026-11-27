// The internal browser's pages: one WebContentsView per tab, only the active one attached over the app window.
import { session, type BrowserWindow, type BrowserWindowConstructorOptions, type WebContents } from 'electron'
import type { BrowserDeviceChoice, BrowserNavAction, BrowserRect, BrowserState } from '../../shared/browser-types.ts'
import { fitDevice, normalizeChoice, resolveDevice, toAddress } from '../../shared/browser-devices.ts'
import { createShortcutRouter, type BrowserShortcut } from '../../shared/browser-shortcuts.ts'
import { guardContents, guardSession, PARTITION } from './guards.ts'
import { watchKeys } from './keys.ts'
import { Parking } from './parking.ts'
import { BrowserTab } from './tab.ts'
import { TabList } from './tabs.ts'

export class BrowserPage {
  private readonly tabs = new TabList<BrowserTab>({
    destroy: (tab) => {
      this.parking.forget(tab.view)
      if (this.attached === tab) this.detach()
      tab.destroy()
    },
    emptied: () => this.finishClose()
  })
  private host: BrowserWindow | null = null
  private attached: BrowserTab | null = null
  /** the renderer has room for the page: not minimized nor covered */
  private visible = false
  /** the browser is maximized, so it is in focus, even while the page itself is covered */
  private panelOpen = false
  /** closed by the user: no square until opened again */
  private closed = false
  private stage: BrowserRect = { x: 0, y: 0, width: 0, height: 0 }
  private device: BrowserDeviceChoice | null = null
  private scale = 1
  private guarded = false
  private readonly route = createShortcutRouter(process.platform)
  private readonly watched = new WeakSet<BrowserWindow>()
  private readonly parking = new Parking<BrowserTab['view']>(
    () => (this.host && !this.host.isDestroyed() ? this.host.contentView : null),
    () => this.attached?.view ?? null
  )

  private readonly getWin: () => BrowserWindow | null
  private readonly loginsFor: (url: string) => string[]

  constructor(getWin: () => BrowserWindow | null, loginsFor: (url: string) => string[]) {
    this.getWin = getWin
    this.loginsFor = loginsFor
  }

  state(): BrowserState {
    const tab = this.tabs.active
    const wc = tab?.contents()
    const url = tab?.url() ?? ''
    return {
      closed: this.closed,
      tabs: this.tabs.items.map((t) => ({
        id: t.id, url: t.url(), title: t.url() ? t.contents()?.getTitle() ?? '' : '', loading: t.contents()?.isLoading() ?? false
      })),
      activeId: tab?.id ?? null,
      fresh: tab?.fresh ?? false,
      url,
      title: wc?.getTitle() ?? '',
      loading: wc?.isLoading() ?? false,
      canGoBack: wc?.navigationHistory.canGoBack() ?? false,
      canGoForward: wc?.navigationHistory.canGoForward() ?? false,
      error: tab?.error,
      device: this.device,
      scale: this.scale,
      logins: this.loginsFor(url)
    }
  }

  contents(): WebContents | null {
    return this.tabs.active?.contents() ?? null
  }

  tabList(): readonly BrowserTab[] {
    return this.tabs.items
  }

  tabById(id: number): BrowserTab | null {
    return this.tabs.items.find((t) => t.id === id) ?? null
  }

  /** keeps a tab painting while something films it, on screen or not */
  hold(id: number): () => void {
    const tab = this.tabById(id)
    return tab ? this.parking.hold(tab.view) : () => {}
  }

  /** a new tab for a thread's tool, bringing a closed browser back; the keyboard stays where it is */
  openTab(): BrowserTab | null {
    return this.bind() ? this.add() : null
  }

  emit(): void {
    const win = this.getWin()
    if (win && !win.isDestroyed()) win.webContents.send('browser:changed', this.state())
  }

  /** the window the tabs live in; another one (the old was closed) starts from nothing */
  private bind(): BrowserWindow | null {
    const win = this.getWin()
    if (!win || win.isDestroyed()) return null
    if (this.host !== win) {
      this.release()
      this.host = win
    }
    if (!this.watched.has(win)) {
      this.watched.add(win)
      watchKeys(win.webContents, this.route, () => this.panelOpen, (s) => this.shortcut(s))
      // a reloaded interface forgot the panel: the keys go back to the app
      win.webContents.on('did-start-navigation', (e) => {
        if (!e.isMainFrame || e.isSameDocument) return
        this.panelOpen = false
        this.hide()
      })
      win.once('closed', () => {
        if (this.host === win) this.release()
      })
    }
    return win
  }

  private createTab(popup?: BrowserWindowConstructorOptions): BrowserTab {
    if (!this.guarded) {
      guardSession(session.fromPartition(PARTITION))
      this.guarded = true
    }
    const tab = new BrowserTab(() => this.emit(), popup)
    const wc = tab.view.webContents
    // a page never put on screen would have no size: the threads' tools need its layout
    tab.view.setBounds({ x: 0, y: 0, width: 1280, height: 800 })
    guardContents(wc, (options) => this.add(options).view.webContents)
    watchKeys(wc, this.route, () => true, (s) => this.shortcut(s))
    // window.close() from the page, as sign-in popups do
    wc.once('destroyed', () => {
      this.tabs.close(tab.id)
      this.refresh()
    })
    return tab
  }

  private add(popup?: BrowserWindowConstructorOptions): BrowserTab {
    const tab = this.createTab(popup)
    this.tabs.open(tab)
    this.closed = false
    this.refresh()
    return tab
  }

  /** brings the browser back, with a tab to type in */
  open(): void {
    if (!this.bind()) return
    this.closed = false
    if (!this.tabs.active) this.add()
    else this.emit()
  }

  newTab(): void {
    if (!this.bind() || this.closed) return
    this.add()
    // the address bar belongs to the interface
    this.host?.webContents.focus()
  }

  activateTab(id: number): void {
    this.tabs.activate(id)
    this.refresh()
  }

  /** the last one closes the browser */
  closeTab(id: number): void {
    const focused = this.attached?.id === id
    this.tabs.close(id)
    this.refresh()
    // an empty tab leaves the typing to the address bar
    if (focused && !this.tabs.active?.fresh) this.contents()?.focus()
  }

  /** destroys every page; cookies and logins stay in the persistent partition */
  close(): void {
    this.tabs.clear()
    this.finishClose()
  }

  private finishClose(): void {
    this.closed = true
    this.panelOpen = false
    this.visible = false
    this.device = null
    this.scale = 1
    if (this.host && !this.host.isDestroyed()) this.host.webContents.focus()
    this.emit()
  }

  setPanelOpen(open: boolean): void {
    if (this.bind()) this.panelOpen = open && !this.closed
  }

  show(rect: BrowserRect): void {
    // a late call from the panel must not bring a closed browser back
    if (!this.bind() || this.closed) return
    this.visible = true
    this.stage = rect
    if (!this.tabs.active) this.add()
    else this.refresh()
  }

  setBounds(rect: BrowserRect): void {
    this.stage = rect
    if (this.attached) this.layout()
  }

  /** the native view paints above the whole page: minimized means detached */
  hide(): void {
    this.visible = false
    if (!this.attached) return
    this.detach()
    if (this.host && !this.host.isDestroyed()) this.host.webContents.focus()
  }

  private detach(): void {
    if (this.attached && this.host && !this.host.isDestroyed()) this.host.contentView.removeChildView(this.attached.view)
    this.attached = null
    this.parking.sync()
  }

  /** attaches the tab that should be in sight, then tells the interface */
  private refresh(): void {
    const wanted = this.visible ? this.tabs.active : null
    if (wanted !== this.attached) {
      this.detach()
      if (wanted && this.host && !this.host.isDestroyed()) {
        this.host.contentView.addChildView(wanted.view)
        this.attached = wanted
      }
    }
    if (this.attached) this.layout()
    this.parking.sync()
    this.emit()
  }

  private layout(): void {
    if (!this.attached || !this.host) return
    // the renderer measures CSS pixels, which differ from window points when the app is zoomed
    const zoom = this.host.webContents.getZoomFactor()
    const stage = { x: this.stage.x * zoom, y: this.stage.y * zoom, width: this.stage.width * zoom, height: this.stage.height * zoom }
    const device = this.device ? resolveDevice(this.device) : null
    const { bounds, scale } = fitDevice(stage, device)
    this.attached.view.setBounds(bounds)
    void this.attached.emulate(device, scale)
    if (scale === this.scale) return
    this.scale = scale
    this.emit()
  }

  async setDevice(choice: BrowserDeviceChoice | null): Promise<void> {
    this.device = choice ? normalizeChoice(choice) : null
    const device = this.device ? resolveDevice(this.device) : null
    this.scale = fitDevice(this.stage, device).scale
    const done = this.tabs.active?.emulate(device, this.scale)
    if (this.attached) this.layout()
    await done
    this.emit()
  }

  navigate(input: string): void {
    const url = toAddress(input)
    const tab = this.tabs.active
    const wc = tab?.contents()
    if (!tab || !wc) return
    if (!url) {
      tab.error = 'endereço não permitido (só páginas web)'
      this.emit()
      return
    }
    // a failed load is reported by did-fail-load
    void wc.loadURL(url).catch(() => {})
    wc.focus()
  }

  nav(action: BrowserNavAction): void {
    const wc = this.contents()
    if (!wc) return
    if (action === 'back') wc.navigationHistory.goBack()
    else if (action === 'forward') wc.navigationHistory.goForward()
    else if (action === 'reload') wc.reload()
    else wc.stop()
  }

  private shortcut(action: BrowserShortcut): void {
    if (action === 'reload') this.contents()?.reload()
    else if (action === 'hard-reload') this.contents()?.reloadIgnoringCache()
    else if (action === 'new-tab') this.newTab()
    else if (this.tabs.active) this.closeTab(this.tabs.active.id)
  }

  /** frees the pages without marking the browser as closed: the window went away, or the app is quitting */
  release(): void {
    this.visible = false
    this.panelOpen = false
    this.tabs.clear()
    this.host = null
  }
}

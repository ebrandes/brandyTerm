// The live mirror of the internal browser on paired phones: the same WebContents the threads use, filmed over the
// DevTools protocol. A tab out of sight emits no screencast, so a still is captured whenever the film goes quiet.
import type { WebContents } from 'electron'
import type { CdpCommand } from '../../shared/browser-emulation.ts'
import type { BrowserNavAction, BrowserState } from '../../shared/browser-types.ts'
import { toAddress } from '../../shared/browser-devices.ts'
import type { MirrorPush, MirrorTabs } from '../../shared/remote/mirror.ts'
import { acquire, leave, send } from './debugger-hub.ts'
import { inputCommands } from './mirror-input.ts'

const FILM = { format: 'jpeg', quality: 55, maxWidth: 1000, maxHeight: 1600 }
const SETUP: CdpCommand[] = [['Page.enable', {}], ['Page.startScreencast', FILM]]
const MIN_GAP_MS = 150
const QUIET_MS = 1000
/** a capture can stay unanswered for good: past this it is given up and the next tick tries again */
const SHOT_MS = 5000

/** the promise, unless the deadline passes first */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('A página não respondeu a tempo.')), ms) })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}
const NAV: BrowserNavAction[] = ['back', 'forward', 'reload', 'stop']

export interface MirrorPage {
  state(): BrowserState
  tabById(id: number): { id: number; contents(): WebContents | null } | null
  openTab(): { id: number } | null
  /** keeps the tab painting, on screen or not, until the returned function is called */
  hold(tabId: number): () => void
  activateTab(id: number): void
}

export interface MirrorDeps {
  page: MirrorPage
  /** false when the device is not connected */
  push(deviceId: string, msg: MirrorPush): boolean
  /** the device still has the browser permission */
  allowed(deviceId: string): boolean
}

interface Watch {
  tabId: number
  wc: WebContents
  timer: ReturnType<typeof setInterval>
  sentAt: number
  last: string
  shooting: boolean
  release: () => void
  onMessage: (e: unknown, method: string, params: unknown) => void
}

interface Film { data?: unknown; sessionId?: number; metadata?: { deviceWidth?: number; deviceHeight?: number } }

export class Mirror {
  private readonly watches = new Map<string, Watch>()
  private readonly deps: MirrorDeps

  constructor(deps: MirrorDeps) {
    this.deps = deps
  }

  tabs(deviceId: string): MirrorTabs {
    const s = this.deps.page.state()
    return {
      tabs: s.tabs, activeId: s.activeId, watching: this.watches.get(deviceId)?.tabId ?? null,
      canGoBack: s.canGoBack, canGoForward: s.canGoForward
    }
  }

  /** watches a tab: the one asked for, else the active one, else a new one */
  async start(deviceId: string, tabId?: number): Promise<MirrorTabs> {
    this.stop(deviceId)
    const id = tabId ?? this.deps.page.state().activeId ?? this.deps.page.openTab()?.id
    const wc = id === undefined ? null : this.deps.page.tabById(id)?.contents()
    if (id === undefined || !wc) throw new Error('Aba não encontrada no computador')
    const watch: Watch = {
      tabId: id, wc, sentAt: 0, last: '', shooting: false, release: this.deps.page.hold(id),
      onMessage: (_e, method, params) => {
        if (method === 'Page.screencastFrame') this.film(deviceId, watch, params as Film)
      },
      timer: setInterval(() => void this.still(deviceId, watch), QUIET_MS)
    }
    this.watches.set(deviceId, watch)
    wc.debugger.on('message', watch.onMessage)
    try {
      await acquire(wc, 'mirror', SETUP)
    } catch (error) {
      this.stop(deviceId)
      throw error
    }
    void this.still(deviceId, watch)
    return this.tabs(deviceId)
  }

  stop(deviceId: string): void {
    const watch = this.watches.get(deviceId)
    if (!watch) return
    this.watches.delete(deviceId)
    clearInterval(watch.timer)
    watch.release()
    if (watch.wc.isDestroyed()) return
    watch.wc.debugger.off('message', watch.onMessage)
    // another phone on the same tab keeps the film running
    if ([...this.watches.values()].some(w => w.wc === watch.wc)) return
    if (watch.wc.debugger.isAttached()) void send(watch.wc, 'Page.stopScreencast').catch(() => {})
    leave(watch.wc, 'mirror')
  }

  stopAll(): void {
    for (const id of [...this.watches.keys()]) this.stop(id)
  }

  /** drops whoever lost the permission */
  prune(): void {
    for (const id of [...this.watches.keys()]) if (!this.deps.allowed(id)) this.end(id, 'Permissão removida no computador')
  }

  async input(deviceId: string, input: unknown): Promise<void> {
    const { wc } = this.watched(deviceId)
    for (const [method, params] of inputCommands(input)) await send(wc, method, params)
  }

  async activate(deviceId: string, tabId: number): Promise<MirrorTabs> {
    if (!this.deps.page.tabById(tabId)) throw new Error('Aba não encontrada no computador')
    this.deps.page.activateTab(tabId)
    return this.start(deviceId, tabId)
  }

  nav(deviceId: string, action: string): void {
    const { wc } = this.watched(deviceId)
    if (!NAV.includes(action as BrowserNavAction)) throw new Error('Ação inválida')
    if (action === 'back') wc.navigationHistory.goBack()
    else if (action === 'forward') wc.navigationHistory.goForward()
    else if (action === 'reload') wc.reload()
    else wc.stop()
  }

  navigate(deviceId: string, input: string): void {
    const { wc } = this.watched(deviceId)
    const url = toAddress(input)
    if (!url) throw new Error('Endereço não permitido (só páginas web)')
    // a failed load shows up in the picture itself
    void wc.loadURL(url).catch(() => {})
  }

  private watched(deviceId: string): Watch {
    const watch = this.watches.get(deviceId)
    if (!watch || watch.wc.isDestroyed()) throw new Error('Espelho parado')
    return watch
  }

  private end(deviceId: string, reason: string): void {
    this.stop(deviceId)
    this.deps.push(deviceId, { t: 'end', reason })
  }

  private film(deviceId: string, watch: Watch, p: Film): void {
    const ack = (): void => {
      if (!watch.wc.isDestroyed() && watch.wc.debugger.isAttached()) {
        void send(watch.wc, 'Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {})
      }
    }
    // the ack paces the film: the next frame only comes after it
    setTimeout(ack, MIN_GAP_MS)
    const { deviceWidth, deviceHeight } = p.metadata ?? {}
    if (typeof p.data === 'string' && deviceWidth && deviceHeight) this.deliver(deviceId, watch, p.data, deviceWidth, deviceHeight)
  }

  private async still(deviceId: string, watch: Watch): Promise<void> {
    if (this.watches.get(deviceId) !== watch) return
    if (watch.wc.isDestroyed()) return this.end(deviceId, 'A aba foi fechada')
    if (!this.deps.allowed(deviceId)) return this.end(deviceId, 'Permissão removida no computador')
    if (watch.shooting || Date.now() - watch.sentAt < QUIET_MS) return
    watch.shooting = true
    try {
      const shot = await within(this.capture(watch.wc), SHOT_MS)
      if (this.watches.get(deviceId) === watch) this.deliver(deviceId, watch, shot.data, shot.width, shot.height)
    } catch {
      // a page in the middle of a load: the next tick tries again
    } finally {
      watch.shooting = false
    }
  }

  private async capture(wc: WebContents): Promise<{ data: string; width: number; height: number }> {
    // also recovers an attachment another part of the app dropped
    await acquire(wc, 'mirror')
    const m = (await send(wc, 'Page.getLayoutMetrics')) as { cssVisualViewport: { clientWidth: number; clientHeight: number } }
    const shot = (await send(wc, 'Page.captureScreenshot', { format: 'jpeg', quality: FILM.quality })) as { data: string }
    const { clientWidth, clientHeight } = m.cssVisualViewport
    return { data: shot.data, width: clientWidth, height: clientHeight }
  }

  private deliver(deviceId: string, watch: Watch, data: string, width: number, height: number): void {
    if (!this.deps.allowed(deviceId)) return this.end(deviceId, 'Permissão removida no computador')
    if (data === watch.last) return
    watch.last = data
    watch.sentAt = Date.now()
    if (!this.deps.push(deviceId, { t: 'frame', tabId: watch.tabId, data, width, height })) this.stop(deviceId)
  }
}

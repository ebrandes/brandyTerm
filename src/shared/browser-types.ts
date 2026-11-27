// The internal browser: what the renderer and the main process say to each other.

export interface BrowserRect {
  x: number
  y: number
  width: number
  height: number
}

/** the emulated screen; null in a BrowserDeviceChoice means "fill the window", with no emulation */
export interface BrowserDeviceChoice {
  /** preset id, or 'responsive' for a free width and height */
  id: string
  width: number
  height: number
  /** free sizes only: false emulates a desktop window; otherwise a phone (viewport, touch, user agent) */
  mobile?: boolean
}

export interface BrowserTabInfo {
  id: number
  url: string
  title: string
  loading: boolean
}

/** url, title, loading, history, error and logins are the active tab's */
export interface BrowserState {
  /** closed by the user (button or last tab): no square until opened again */
  closed: boolean
  tabs: BrowserTabInfo[]
  activeId: number | null
  /** the active tab was opened by the user and is still empty */
  fresh: boolean
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  /** why the last page did not load */
  error?: string
  device: BrowserDeviceChoice | null
  /** how much the emulated screen was shrunk to fit (1 = real size) */
  scale: number
  /** user names saved for the page's exact origin; the passwords never leave the main process */
  logins: string[]
}

export interface BrowserImportInfo {
  /** false: this system does not allow the import; `reason` says why */
  supported: boolean
  reason?: string
  profiles: { id: string; name: string }[]
  savedPasswords: number
}

export interface BrowserImportRequest {
  profileId: string
  cookies: boolean
  passwords: boolean
}

export type BrowserImportResult =
  | { ok: true; cookies: number; cookiesSkipped: number; passwords: number; passwordsSkipped: number }
  | { ok: false; error: string }

export type BrowserNavAction = 'back' | 'forward' | 'reload' | 'stop'

export interface BrowserApi {
  get(): Promise<BrowserState>
  onChange(cb: (s: BrowserState) => void): () => void
  /** a thread opened a page: the browser should come up for the user to watch */
  onReveal(cb: () => void): () => void
  /** attaches the page over `rect` (CSS px of this window) */
  show(rect: BrowserRect): Promise<void>
  /** moves the attached page; ignored while hidden */
  setBounds(rect: BrowserRect): Promise<void>
  hide(): Promise<void>
  /** brings the browser back (after a close), with at least one tab */
  open(): Promise<void>
  /** destroys every tab and frees its memory; cookies and logins are kept */
  close(): Promise<void>
  newTab(): Promise<void>
  activateTab(id: number): Promise<void>
  /** closing the last tab closes the browser */
  closeTab(id: number): Promise<void>
  /** maximized or not: while it is, the browser's shortcuts act on it */
  setPanelOpen(open: boolean): Promise<void>
  navigate(input: string): Promise<void>
  nav(action: BrowserNavAction): Promise<void>
  setDevice(device: BrowserDeviceChoice | null): Promise<void>
  importInfo(): Promise<BrowserImportInfo>
  importChrome(req: BrowserImportRequest): Promise<BrowserImportResult>
  /** fills the page's login form with the saved password of this user */
  fill(username: string): Promise<boolean>
  /** erases the browser's cookies, site data and imported passwords */
  clearData(): Promise<void>
}

// Looks for a paired host that stopped answering: the router may have given it another IP, and the
// saved address is the only one the retries know.
import type { Browse, BrowseHandle } from './browse.ts'
import type { DiscoveredHost } from '../../shared/remote/machine.ts'

/** a drop shorter than this is left to the reconnect retries */
export const SEARCH_DELAY_MS = 5_500
export const SEARCH_MS = 12_000
export const SEARCH_PAUSE_MS = 45_000

export interface SearchDeps {
  browse: Browse
  /** a paired host is offline right now */
  offline: () => boolean
  found: (h: DiscoveredHost) => void
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (h: unknown) => void
}

/** Browses in bursts while a paired host is offline. Each burst is a new browser, because a browser
 * reports a service only once and would not tell that its address changed. What is found is only an
 * address to dial: the handshake still demands the paired key. */
export class AddressSearch {
  private readonly deps: SearchDeps
  private timer: unknown = null
  private browser: BrowseHandle | null = null

  constructor(deps: SearchDeps) { this.deps = deps }

  /** Call whenever a host comes, goes or is removed. */
  check(): void {
    if (!this.deps.offline()) return this.stop()
    if (this.timer === null) this.after(SEARCH_DELAY_MS, () => this.open())
  }

  stop(): void {
    if (this.timer !== null) this.deps.clearTimeout(this.timer)
    this.timer = null
    this.close()
  }

  private open(): void {
    this.after(SEARCH_MS, () => {
      this.close()
      this.after(SEARCH_PAUSE_MS, () => this.open())
    })
    this.browser = this.deps.browse(this.deps.found, () => {})
  }

  private close(): void {
    this.browser?.stop()
    this.browser = null
  }

  private after(ms: number, fn: () => void): void {
    this.timer = this.deps.setTimeout(() => { this.timer = null; fn() }, ms)
  }
}

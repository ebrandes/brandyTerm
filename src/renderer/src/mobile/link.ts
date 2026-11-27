// The phone's connection to one computer: it dials, keeps the latest state and reconnects until the computer
// removes this phone.
import { connectChannel, type SecureChannel } from '../../../shared/remote/channel.ts'
import { fromB64 } from '../../../shared/remote/crypto.ts'
import { REVOKED_TOPIC, type Socket } from '../../../shared/remote/protocol.ts'
import type { AppState } from '../../../shared/types.ts'
import type { Identity } from './identity.ts'
import type { SavedHost } from './hosts-store.ts'

export type LinkStatus = 'connecting' | 'online' | 'offline' | 'removed'

export const RETRY_MS = [1000, 2000, 4000, 8000, 16000, 30000]
/** the time to open the WebSocket counts too */
const CONNECT_MS = 8000
/** after this many failures the page suggests pairing again: a phone removed while away is never told */
export const HINT_AFTER = 4

export interface LinkDeps {
  dial(address: string): Socket
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

type PushListener = (topic: string, payload: unknown) => void

export class HostLink {
  status: LinkStatus = 'offline'
  state: AppState | null = null
  /** failed attempts since the last connection */
  failures = 0
  error = ''
  /** grows with every change, for useSyncExternalStore */
  version = 0
  readonly host: SavedHost
  private ch: SecureChannel | null = null
  private timer: unknown = null
  private run = 0
  private stopped = true
  private readonly watchers = new Set<() => void>()
  private readonly pushes = new Set<PushListener>()
  private readonly identity: Identity
  private readonly deps: LinkDeps

  constructor(host: SavedHost, identity: Identity, deps: LinkDeps) {
    this.host = host
    this.identity = identity
    this.deps = deps
  }

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.connect()
  }

  stop(): void {
    this.stopped = true
    this.run++
    this.cancel()
    const ch = this.ch
    this.ch = null
    ch?.close('saiu')
    this.set('offline')
  }

  /** the page came back to the front, or the user asked */
  retryNow(): void {
    if (this.stopped || this.status !== 'offline') return
    this.cancel()
    this.connect()
  }

  request<T = unknown>(channel: string, arg?: unknown): Promise<T> {
    if (!this.ch) return Promise.reject(new Error('Sem conexão com o computador'))
    return this.ch.request(channel, arg) as Promise<T>
  }

  subscribe(cb: () => void): () => void {
    this.watchers.add(cb)
    return () => void this.watchers.delete(cb)
  }

  /** pushes other than the state: terminal output and the mirrored browser */
  onPush(cb: PushListener): () => void {
    this.pushes.add(cb)
    return () => void this.pushes.delete(cb)
  }

  private set(status: LinkStatus): void {
    this.status = status
    this.changed()
  }

  private changed(): void {
    this.version++
    for (const cb of [...this.watchers]) cb()
  }

  private cancel(): void {
    if (this.timer !== null) this.deps.clearTimeout(this.timer)
    this.timer = null
  }

  private connect(): void {
    const run = ++this.run
    this.set('connecting')
    let attempt: Promise<SecureChannel>
    try {
      const sock = this.deps.dial(this.host.address)
      attempt = connectChannel(sock, this.identity.key, fromB64(this.host.pub), this.identity.me, CONNECT_MS)
    } catch (e) {
      return this.failed(run, e)
    }
    attempt.then(ch => this.connected(run, ch), e => this.failed(run, e))
  }

  private connected(run: number, ch: SecureChannel): void {
    if (run !== this.run) return ch.close('descartado')
    if (ch.peer.id !== this.host.machine.id) {
      ch.close('identidade não confere')
      return this.failed(run, new Error('identidade não confere'))
    }
    this.ch = ch
    this.failures = 0
    this.error = ''
    // the phone serves nothing
    ch.serve(() => { throw new Error('sem handler') })
    ch.onPush((topic, payload) => {
      if (run === this.run) this.pushed(topic, payload)
    })
    ch.onClose(() => this.failed(run, new Error('conexão encerrada')))
    this.set('online')
  }

  private pushed(topic: string, payload: unknown): void {
    if (topic === 'state') {
      if (typeof payload !== 'object' || payload === null) return
      this.state = payload as AppState
      return this.changed()
    }
    if (topic === REVOKED_TOPIC) {
      this.stopped = true
      this.state = null
      this.run++
      const ch = this.ch
      this.ch = null
      ch?.close('removido')
      return this.set('removed')
    }
    for (const cb of [...this.pushes]) cb(topic, payload)
  }

  private failed(run: number, error: unknown): void {
    if (run !== this.run || this.stopped) return
    this.run++
    this.ch = null
    this.error = error instanceof Error ? error.message : String(error)
    const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)]
    this.failures++
    this.cancel()
    this.timer = this.deps.setTimeout(() => {
      this.timer = null
      this.connect()
    }, wait)
    this.set('offline')
  }
}

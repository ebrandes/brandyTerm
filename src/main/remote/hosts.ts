// Connections from this machine to the hosts it paired with. Keys stay here, in the main process.
import { EventEmitter } from 'node:events'
import { connectChannel, type SecureChannel } from '../../shared/remote/channel.ts'
import { fromB64, toB64, type KeyPair } from '../../shared/remote/crypto.ts'
import type { DiscoveredHost, MachineInfo, RemoteHostInfo, TrustedDevice } from '../../shared/remote/machine.ts'
import type { Socket } from '../../shared/remote/protocol.ts'
import type { AppState } from '../../shared/types.ts'
import { diagLog } from '../diag-log.ts'
import { AddressSearch } from './address-search.ts'
import type { Browse, BrowseHandle } from './browse.ts'
import { HostAddresses } from './host-addresses.ts'
import { pairWithHost } from './host-pair-client.ts'
import { mutualDialAddress } from './mutual-peer.ts'
import type { TrustStore } from './trust.ts'

export const RETRY_MS = [1000, 2000, 4000, 8000, 16000, 30000]
/** mDNS browsing stops this long after the last discover(true) or discovered() call */
export const DISCOVER_MS = 15_000

const VERSION_MISMATCH = 'versão diferente'
/** what to do about a peer on another protocol version (pairing or dialing) */
const updateText = (name?: string): string =>
  name ? `atualize o BrandyTerm em ${name}` : 'atualize o BrandyTerm no outro computador'

export interface HostsDeps {
  trust: TrustStore
  /** this machine's key; a function so remote-key.json is created only when a pairing or a dial needs it */
  own: KeyPair | (() => KeyPair)
  me: MachineInfo | (() => MachineInfo)
  dial: (address: string) => Socket
  /** where remote-hosts.json lives */
  dir: string
  browse?: Browse
  setTimeout?: (fn: () => void, ms: number) => unknown
  clearTimeout?: (h: unknown) => void
  /** the port this machine's Acesso remoto listens on; given, pairing offers the way back */
  serverPort?: () => number
  /** the host accepted the way back and now controls this machine: Acesso remoto must be on */
  onMutual?: () => void
}

interface Entry {
  device: TrustedDevice
  address: string
  ch: SecureChannel | null
  online: boolean
  since: string
  error?: string
  attempt: number
  timer: unknown
  gen: number
  connecting: boolean
  /** socket of the handshake in flight, so stop()/revoke can close it */
  sock: Socket | null
}

export class RemoteHosts extends EventEmitter {
  private readonly deps: HostsDeps
  private readonly addresses: HostAddresses
  private readonly entries = new Map<string, Entry>()
  /** last state each host pushed: kept while it is offline, dropped when it is unpaired. Not persisted. */
  private readonly lastState = new Map<string, AppState>()
  private readonly seen = new Map<string, DiscoveredHost>()
  private readonly pairing = new Set<Socket>()
  private browser: BrowseHandle | null = null
  private lease: unknown = null
  private search: AddressSearch | null = null
  private started = false
  private readonly setT: (fn: () => void, ms: number) => unknown
  private readonly clearT: (h: unknown) => void
  private readonly onTrust = (): void => this.sync()

  constructor(deps: HostsDeps) {
    super()
    this.deps = deps
    this.addresses = new HostAddresses(deps.dir)
    this.setT = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearT = deps.clearTimeout ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>))
    if (!deps.browse) return
    this.search = new AddressSearch({
      browse: deps.browse, setTimeout: this.setT, clearTimeout: this.clearT,
      offline: () => this.started && [...this.entries.values()].some(e => !e.online),
      found: h => this.moved(h)
    })
    this.on('hosts', () => this.search?.check())
  }

  private me(): MachineInfo { return typeof this.deps.me === 'function' ? this.deps.me() : this.deps.me }
  private own(): KeyPair { return typeof this.deps.own === 'function' ? this.deps.own() : this.deps.own }

  /** Dials only the trusted hosts (none until the first pairing). mDNS only while the pairing list is
   * open (discover) or while one of those hosts is offline (AddressSearch). */
  start(): void {
    if (this.started) return
    this.started = true
    this.deps.trust.on('change', this.onTrust)
    this.sync()
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    this.deps.trust.off('change', this.onTrust)
    this.stopBrowse()
    this.search?.stop()
    for (const id of [...this.entries.keys()]) this.drop(id)
    for (const s of this.pairing) { try { s.close() } catch { /* already closed */ } }
    this.pairing.clear()
  }

  /** mDNS browsing, only while the pairing list is open: on starts or extends it, off stops it. A renderer
   * that never says it closed is covered by the lease: DISCOVER_MS without discover(true)/discovered() stops it. */
  discover(on: boolean): void {
    if (!on || !this.started) return this.stopBrowse()
    if (!this.browser && this.deps.browse) {
      this.browser = this.deps.browse(h => this.onSeen(h), id => { this.seen.delete(id) })
    }
    this.renewLease()
  }

  private renewLease(): void {
    if (this.lease !== null) this.clearT(this.lease)
    this.lease = this.setT(() => { this.lease = null; this.stopBrowse() }, DISCOVER_MS)
  }

  private stopBrowse(): void {
    if (this.lease !== null) this.clearT(this.lease)
    this.lease = null
    this.browser?.stop()
    this.browser = null
    this.seen.clear()
  }

  list(): RemoteHostInfo[] {
    return [...this.entries.values()].map(e => ({
      machine: { id: e.device.machineId, name: e.device.name, os: e.device.os === 'phone' ? 'linux' : e.device.os },
      online: e.online,
      ...(e.online ? {} : { since: e.since }),
      address: e.address,
      ...(e.error ? { error: e.error } : {})
    }))
  }

  states(): { machineId: string; state: AppState }[] {
    return [...this.lastState].map(([machineId, state]) => ({ machineId, state }))
  }

  /** Hosts seen on the LAN that are not paired (and not this machine). Asking means the list is still open. */
  discovered(): DiscoveredHost[] {
    if (this.browser) this.renewLease()
    return this.unpaired()
  }

  private unpaired(): DiscoveredHost[] {
    const known = new Set(this.deps.trust.list('host').map(d => d.machineId))
    return [...this.seen.values()].filter(h => !known.has(h.machineId) && h.machineId !== this.me().id)
  }

  call(machineId: string, channel: string, arg: unknown): Promise<unknown> {
    const e = this.entries.get(machineId)
    if (!e) return Promise.reject(new Error('Máquina desconhecida'))
    if (!e.online || !e.ch) return Promise.reject(new Error(`${e.device.name} está offline`))
    return e.ch.request(channel, arg)
  }

  async pair(address: string, code: string): Promise<MachineInfo> {
    const own = this.own()
    const sockets = this.pairing
    const dial = (a: string): Socket => {
      const s = this.deps.dial(a)
      sockets.add(s)
      const close = s.close.bind(s)
      s.close = () => { sockets.delete(s); close() }
      return s
    }
    diagLog('remote', 'info', 'pareando com host', { address })
    const host = await pairWithHost(
      { dial, ownPub: own.pub, me: this.me(), port: this.deps.serverPort?.(), setTimeout: this.setT, clearTimeout: this.clearT },
      address, code
    ).catch((e: unknown) => {
      diagLog('remote', 'warn', 'pareamento com host falhou', { address, error: e instanceof Error ? e.message : String(e) })
      if (!(e instanceof Error) || e.message !== VERSION_MISMATCH) throw e
      // the name the list showed for that address, when it did
      throw new Error(updateText([...this.seen.values()].find(h => h.address === address)?.name))
    })
    this.adopt(host, address)
    if (host.mutual) this.serveBack(host)
    return host.machine
  }

  /** Trusts a paired computer as a host and dials it: after pair(), or when it paired with this machine's code. */
  adopt(host: { pub: string; machine: MachineInfo }, address: string): void {
    const { id, name, os } = host.machine
    const existing = this.entries.get(id)
    if (existing) existing.address = address
    this.addresses.set(id, address) // before trust.add: its 'change' makes sync() see the address
    this.deps.trust.add({ pub: host.pub, role: 'host', machineId: id, name, os })
    diagLog('remote', 'info', 'pareado com host', { host: name, address })
    // a re-paired machine replaces its old key
    this.deps.trust.revokeOthers(id, host.pub, 'host')
    this.sync()
    this.retryNow(id, address)
  }

  /** The way back of a mutual pairing: the host, proven by the code, may control this machine too. */
  private serveBack({ pub, machine }: { pub: string; machine: MachineInfo }): void {
    this.deps.trust.add({ pub, role: 'client', machineId: machine.id, name: machine.name, os: machine.os, browser: false })
    this.deps.trust.revokeOthers(machine.id, pub, 'client')
    this.deps.onMutual?.()
  }

  // ---- connection management ----

  /** Brings entries in line with the trusted hosts and the remembered addresses. */
  private sync(): void {
    if (!this.started) return
    const chosen = new Map<string, TrustedDevice>()
    for (const d of this.deps.trust.list('host')) {
      const cur = chosen.get(d.machineId)
      // the key already in use wins until it is gone; otherwise the latest listed
      if (!cur || this.entries.get(d.machineId)?.device.pub !== cur.pub) chosen.set(d.machineId, d)
    }
    let changed = false
    for (const id of [...this.entries.keys()]) {
      if (chosen.has(id)) continue
      this.drop(id)
      this.addresses.delete(id) // revoked
      changed = true
    }
    for (const [id, d] of chosen) {
      const e = this.entries.get(id)
      if (e) {
        if (e.device.pub !== d.pub) { this.rekey(e, d); changed = true }
        else if (e.device.name !== d.name || e.device.os !== d.os) { e.device = d; changed = true }
        continue
      }
      const address = this.addresses.get(id)
      if (!address) continue
      this.entries.set(id, {
        device: d, address, ch: null, online: false, since: new Date().toISOString(),
        attempt: 0, timer: null, gen: 0, connecting: false, sock: null
      })
      changed = true
      this.connect(id)
    }
    if (changed) this.emit('hosts', this.list())
  }

  /** The machine now has another key: forget the old connection and dial with the new one. */
  private rekey(e: Entry, d: TrustedDevice): void {
    this.release(e)
    e.device = d
    e.attempt = 0
    e.error = undefined
    this.connect(d.machineId)
  }

  private release(e: Entry): void {
    e.gen++
    this.cancel(e)
    e.connecting = false
    e.online = false
    e.sock?.close()
    e.sock = null
    const ch = e.ch
    e.ch = null
    ch?.close('removido')
  }

  private drop(id: string): void {
    const e = this.entries.get(id)
    if (!e) return
    this.entries.delete(id)
    diagLog('remote', 'info', 'host removido', { host: e.device.name })
    this.lastState.delete(id)
    this.release(e)
  }

  private cancel(e: Entry): void {
    if (e.timer !== null) this.clearT(e.timer)
    e.timer = null
  }

  private onSeen(h: DiscoveredHost): void {
    this.seen.set(h.machineId, h)
    this.emit('discovered', this.unpaired())
    this.moved(h)
  }

  /** A paired host announced itself: dial it where it says it is now. */
  private moved(h: DiscoveredHost): void {
    if (this.entries.has(h.machineId)) this.retryNow(h.machineId, h.address)
  }

  /** A paired host connected here: offline, it is dialed at that IP (LAN only); its key is still pinned. */
  calledFrom(pub: string, remote: string): void {
    for (const [id, e] of this.entries) {
      if (e.device.pub !== pub || e.online) continue
      const address = mutualDialAddress(remote, Number(e.address.split(':')[1]))
      if (address) this.retryNow(id, address)
    }
  }

  /** Remembers the (possibly new) address and retries at once unless already connected. */
  private retryNow(id: string, address: string): void {
    const e = this.entries.get(id)
    if (!e) return
    if (e.address !== address) {
      e.address = address // persisted only once a handshake succeeds there
      this.emit('hosts', this.list())
    }
    if (e.online || e.connecting) return
    this.cancel(e)
    this.connect(id)
  }

  private connect(id: string): void {
    const e = this.entries.get(id)
    if (!e || !this.started || e.connecting || e.ch) return
    e.connecting = true
    const gen = ++e.gen
    diagLog('remote', 'debug', 'conectando ao host', { host: e.device.name, address: e.address, attempt: e.attempt })
    let sock: Socket
    try { sock = this.deps.dial(e.address) } catch (err) { return this.failed(id, gen, err) }
    e.sock = sock
    connectChannel(sock, this.own(), fromB64(e.device.pub), this.me()).then(
      ch => this.connected(id, gen, ch),
      err => this.failed(id, gen, err)
    )
  }

  private connected(id: string, gen: number, ch: SecureChannel): void {
    const e = this.entries.get(id)
    if (!e || e.gen !== gen || !this.started) return ch.close('descartado')
    e.connecting = false
    e.sock = null
    // the client serves nothing; pushes are the host's state
    ch.serve(() => { throw new Error('sem handler') })
    ch.onPush((topic, payload) => {
      if (topic === 'state' && e.ch === ch && typeof payload === 'object' && payload !== null) {
        this.lastState.set(id, payload as AppState)
        this.emit('state', { machineId: id, state: payload as AppState })
      }
    })
    ch.onClose(() => this.closed(id, gen, ch))
    // identity is the trusted key; the self-reported id must still agree with it
    if (ch.peer.id !== e.device.machineId || toB64(fromB64(ch.peerPub)) !== e.device.pub) {
      e.error = 'identidade não confere'
      e.ch = ch
      diagLog('remote', 'error', 'identidade do host não confere', { host: e.device.name, address: e.address })
      ch.close('identidade não confere')
      return
    }
    e.ch = ch
    e.online = true
    e.error = undefined
    e.attempt = 0
    diagLog('remote', 'info', 'conectado ao host', { host: e.device.name, address: e.address })
    this.addresses.set(id, e.address)
    this.emit('hosts', this.list())
  }

  private closed(id: string, gen: number, ch: SecureChannel): void {
    const e = this.entries.get(id)
    if (!e || e.gen !== gen || e.ch !== ch) return
    e.ch = null
    e.connecting = false
    if (e.online) {
      e.since = new Date().toISOString()
      diagLog('remote', 'info', 'desconectado do host', { host: e.device.name, address: e.address })
    }
    e.online = false
    this.schedule(e, id)
    this.emit('hosts', this.list())
  }

  private failed(id: string, gen: number, err: unknown): void {
    const e = this.entries.get(id)
    if (!e || e.gen !== gen) return
    e.connecting = false
    e.sock = null
    const msg = err instanceof Error ? err.message : String(err)
    e.error = msg === VERSION_MISMATCH ? updateText(e.device.name) : msg
    // the first failure is news; the retries that follow it are not
    diagLog('remote', e.attempt === 0 ? 'warn' : 'debug', 'falha ao conectar ao host', { host: e.device.name, address: e.address, attempt: e.attempt, error: msg })
    this.schedule(e, id)
    this.emit('hosts', this.list())
  }

  private schedule(e: Entry, id: string): void {
    if (!this.started) return
    this.cancel(e)
    const delay = RETRY_MS[Math.min(e.attempt, RETRY_MS.length - 1)]
    e.attempt++
    e.timer = this.setT(() => {
      e.timer = null
      this.connect(id)
    }, delay)
  }
}

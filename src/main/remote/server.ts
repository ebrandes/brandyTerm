// LAN host: pairing and encrypted channels for trusted devices. No Electron here (see index.ts for wiring).
import { EventEmitter } from 'node:events'
import http from 'node:http'
import type net from 'node:net'
import os from 'node:os'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { toB64 } from '../../shared/remote/crypto.ts'
import type { MachineInfo } from '../../shared/remote/machine.ts'
import { PairingWindow } from '../../shared/remote/pairing.ts'
import { acceptChannel, type SecureChannel } from '../../shared/remote/channel.ts'
import { REVOKED_TOPIC, type Socket } from '../../shared/remote/protocol.ts'
import type { AppState } from '../../shared/types.ts'
import { diagLog, diagLogOnChange } from '../diag-log.ts'
import type { CallCtx } from '../rpc/registry.ts'
import { deviceTag, errorText, pairOutcome } from './diag.ts'
import { authorize, filterState } from './host-filter.ts'
import { handlePair, type PairingCtx } from './host-pairing.ts'
import { mutualDialAddress, notifyMutual, type MutualPeer } from './mutual-peer.ts'
import { adapterDescriptions, loadAdapterDescriptions } from './adapters.ts'
import { acceptLan } from './lan.ts'
import { phoneRefusal } from './phone-policy.ts'
import { mobileHandler, type WebRoot } from './mobile-static.ts'
import type { RemoteGuard } from './read-guard.ts'
import type { TrustStore } from './trust.ts'
import { HANDSHAKE_MAX, keepAlive, raiseMaxPayload } from './ws-keepalive.ts'
import { wsSocket } from './ws-socket.ts'

export interface HostDeps {
  state(): AppState
  invoke(channel: string, arg: unknown, ctx: CallCtx): Promise<unknown>
  onChange(cb: () => void): () => void
  trust: TrustStore
  machine(): MachineInfo
  /** mDNS announcement; only when given */
  publish?: (info: { name: string; port: number; txt: Record<string, string> }) => { stop(): void }
  /** connection filter, run before any HTTP; default: local address is a LAN interface and the peer a private IPv4 */
  acceptAddress?: (local: string, remote: string) => boolean
  /** keeps hidden projects, the app's data and dot entries out of remote file calls (read-guard.ts) */
  guard: RemoteGuard
  /** the built renderer folder with the phone page; absent: HTTP answers 404 to everything */
  webRoot?: WebRoot
  /** a device's last connection ended or it was revoked */
  onGone?: (deviceId: string) => void
  /** a trusted device authenticated: its key and the IP it connected from */
  onClient?: (pub: string, remote: string) => void
  /** a computer paired both ways: trust it as a host and dial it; absent: pairing is one way only */
  onMutual?: (peer: MutualPeer) => void
  /** where to dial the peer back, or null (default: a private IPv4 only, see mutualDialAddress) */
  mutualAddress?: (remote: string, port: number) => string | null
}

const IDLE_MS = 10_000
const PUSH_DEBOUNCE_MS = 100
const MAX_UNAUTH = 32
const REMOVED = 'dispositivo removido'

const defaultAccept = (local: string, remote: string): boolean =>
  acceptLan(os.networkInterfaces(), local, remote, adapterDescriptions())

interface Live { ch: SecureChannel; since: string }

export class HostServer extends EventEmitter {
  private readonly deps: HostDeps
  private readonly window = new PairingWindow(() => performance.now())
  private code: string | null = null
  private http: http.Server | null = null
  private wss: WebSocketServer | null = null
  private mdns: { stop(): void } | null = null
  /** the name in the current mDNS announcement */
  private announced: string | null = null
  private readonly live = new Set<Live>()
  private readonly unauth = new Set<WebSocket>()
  private readonly offs: (() => void)[] = []
  private pushTimer: ReturnType<typeof setTimeout> | null = null
  private stopped = true

  constructor(deps: HostDeps) {
    super()
    this.deps = deps
  }

  async start(port: number): Promise<void> {
    if (this.http) throw new Error('já iniciado')
    if (!this.deps.acceptAddress) await loadAdapterDescriptions()
    // a few KB until the device is authenticated (raiseMaxPayload): an unknown socket cannot make the host buffer MBs
    const wss = new WebSocketServer({ noServer: true, maxPayload: HANDSHAKE_MAX })
    const srv = http.createServer(mobileHandler(this.deps.webRoot))
    // listening on 0.0.0.0: anything that did not come in on the LAN is cut before a byte of HTTP is read
    srv.on('connection', sock => this.screen(sock))
    srv.on('upgrade', (req, sock, head) => this.upgrade(wss, req, sock, head))
    wss.on('connection', (ws, req: http.IncomingMessage) => this.onConnection(ws, req.socket.remoteAddress ?? ''))
    await new Promise<void>((resolve, reject) => {
      srv.once('error', reject)
      srv.listen(port, '0.0.0.0', () => { srv.off('error', reject); resolve() })
    })
    this.http = srv
    this.wss = wss
    this.stopped = false
    this.offs.push(this.deps.onChange(() => { this.announce(); this.schedulePush() }))
    this.deps.trust.on('change', this.onTrust)
    this.offs.push(() => this.deps.trust.off('change', this.onTrust))
    this.announce()
    diagLog('remote', 'info', 'servidor ouvindo', { port: this.port() })
  }

  /** (Re)announces the host on the LAN when it has no announcement yet or the machine was renamed. */
  private announce(): void {
    if (!this.deps.publish || this.stopped) return
    const m = this.deps.machine()
    if (this.mdns && this.announced === m.name) return
    try { this.mdns?.stop() } catch { /* best effort */ }
    this.mdns = this.deps.publish({ name: m.name, port: this.port(), txt: { id: m.id, os: m.os, v: '1' } })
    this.announced = m.name
  }

  port(): number {
    const a = this.http?.address()
    return a && typeof a === 'object' ? a.port : 0
  }

  async stop(): Promise<void> {
    if (this.stopped) return
    this.stopped = true
    diagLog('remote', 'info', 'servidor parado', { clients: this.live.size })
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = null
    for (const off of this.offs.splice(0)) off()
    this.window.close()
    this.code = null
    try { this.mdns?.stop() } catch { /* best effort */ }
    this.mdns = null
    this.announced = null
    for (const l of [...this.live]) l.ch.close('servidor parado')
    for (const ws of this.unauth) ws.terminate()
    this.unauth.clear()
    for (const c of this.wss?.clients ?? []) c.terminate()
    this.wss?.close()
    const srv = this.http
    this.http = null
    this.wss = null
    if (srv) {
      await new Promise<void>(resolve => {
        srv.close(() => resolve())
        srv.closeAllConnections()
      })
    }
  }

  openPairing(): string {
    this.code = this.window.open()
    diagLog('remote', 'info', 'pareamento aberto')
    return this.code
  }

  closePairing(): void {
    if (this.code !== null) diagLog('remote', 'info', 'pareamento fechado pelo host')
    this.window.close()
    this.code = null
  }

  /** Pushes to one device only (terminal output, browser frames); false when it is not connected. */
  pushTo(deviceId: string, topic: string, payload: unknown): boolean {
    let sent = false
    for (const l of this.live) {
      if (l.ch.peerPub !== deviceId) continue
      l.ch.push(topic, payload)
      sent = true
    }
    return sent
  }

  clients(): { pub: string; name: string; since: string }[] {
    return [...this.live].map(l => ({ pub: l.ch.peerPub, name: this.deps.trust.get(l.ch.peerPub, 'client')?.name ?? l.ch.peer.name, since: l.since }))
  }

  private screen(sock: net.Socket): void {
    const accept = this.deps.acceptAddress ?? defaultAccept
    let ok = false
    try { ok = accept(sock.localAddress ?? '', sock.remoteAddress ?? '') } catch { ok = false }
    if (!ok) diagLogOnChange(`lan:${sock.remoteAddress}`, 'remote', 'warn', 'conexão recusada: fora da rede local', { address: sock.remoteAddress, local: sock.localAddress })
    if (!ok || this.stopped) sock.destroy()
  }

  private upgrade(wss: WebSocketServer, req: http.IncomingMessage, sock: Duplex, head: Buffer): void {
    if (this.stopped || this.unauth.size >= MAX_UNAUTH) {
      diagLog('remote', 'warn', 'conexão recusada', { reason: this.stopped ? 'servidor parado' : 'muitas conexões sem autenticação', address: req.socket.remoteAddress })
      sock.destroy()
      return
    }
    wss.handleUpgrade(req, sock, head, ws => wss.emit('connection', ws, req))
  }

  private onConnection(ws: WebSocket, remote: string): void {
    this.unauth.add(ws)
    const idle = setTimeout(() => ws.terminate(), IDLE_MS)
    ws.on('close', () => { clearTimeout(idle); this.unauth.delete(ws) })
    keepAlive(ws)
    const sock = wsSocket(ws)
    let first: Uint8Array | string | null = null
    let forward: ((d: Uint8Array | string) => void) | null = null
    const buffered: (Uint8Array | string)[] = []
    let pairing = false
    sock.onMessage(d => {
      if (pairing) return // one message per pairing socket; never buffer for it
      if (first === null) {
        first = d
        if (isPair(d)) { pairing = true; this.pair(ws, sock, d as string, remote) }
        else this.channel(ws, replaying(sock, d, cb => { forward = cb; for (const b of buffered.splice(0)) cb(b) }), idle, remote)
      } else if (forward) forward(d)
      else buffered.push(d)
    })
  }

  private pair(ws: WebSocket, sock: Socket, text: string, remote: string): void {
    const dialBack = this.deps.mutualAddress ?? mutualDialAddress
    const ctx: PairingCtx = {
      window: this.window, code: this.code, trust: this.deps.trust, machine: this.deps.machine(),
      mutual: !!this.deps.onMutual && dialBack(remote, 1024) !== null // any valid port: only the address is judged here
    }
    let res: ReturnType<typeof handlePair>
    try { res = handlePair(text, ctx) } catch { res = { reply: JSON.stringify({ t: 'pair-fail', reason: 'código inválido' }), paired: false } }
    try { sock.send(res.reply) } catch { /* peer already gone */ }
    // single-use socket: close politely, then cut it if the peer does not answer
    ws.close()
    setTimeout(() => ws.terminate(), 1000).unref()
    pairOutcome(res)
    if (res.peer) notifyMutual(this.deps.onMutual!, res.peer, dialBack(remote, res.peer.port)!)
    if (res.paired) this.emit('change')
  }

  private channel(ws: WebSocket, sock: Socket, idle: ReturnType<typeof setTimeout>, remote: string): void {
    const trust = this.deps.trust
    clearTimeout(idle) // acceptChannel has its own handshake timeout
    const trusted = (pub: Uint8Array): boolean => !!trust.get(toB64(pub), 'client')
    acceptChannel(sock, trust.ownKey(), trusted, this.deps.machine(), undefined, () => raiseMaxPayload(ws)).then(ch => {
      const entry: Live = { ch, since: new Date().toISOString() }
      // registered in the same tick as the handshake result: the host expects no pushes
      ch.serve((channel, arg) => this.dispatch(ch, channel, arg))
      ch.onPush(() => {})
      if (this.stopped) return ch.close('servidor parado')
      // revoked while the handshake was in flight
      if (!trust.get(ch.peerPub, 'client')) {
        diagLog('remote', 'warn', 'conexão encerrada: dispositivo removido', { device: deviceTag(ch.peerPub) })
        return dropRevoked(ch)
      }
      const who = { device: deviceTag(ch.peerPub), name: ch.peer.name, os: ch.peer.os }
      diagLog('remote', 'info', 'dispositivo conectado', who)
      this.unauth.delete(ws)
      this.live.add(entry)
      ch.onClose(reason => {
        diagLog('remote', 'info', 'dispositivo desconectado', { ...who, reason })
        this.live.delete(entry)
        if (![...this.live].some(l => l.ch.peerPub === ch.peerPub)) this.deps.onGone?.(ch.peerPub)
        this.emit('change')
      })
      trust.touch(ch.peerPub, entry.since)
      this.deps.onClient?.(ch.peerPub, remote)
      // the client starts from the current state, not from the next change
      ch.push('state', filterState(this.deps.state()))
      this.emit('change')
    }, (error: unknown) => {
      diagLog('remote', 'warn', 'autenticação falhou', { error: errorText(error) })
      ws.terminate()
    })
  }

  private async dispatch(ch: SecureChannel, channel: string, arg: unknown): Promise<unknown> {
    const dev = this.deps.trust.get(ch.peerPub, 'client')
    if (!dev) {
      dropRevoked(ch)
      throw new Error(REMOVED)
    }
    const state = this.deps.state()
    if (channel === 'state:get') return filterState(state)
    const auth = authorize(channel, arg, state)
    try {
      if (!auth.ok) throw new Error(auth.error)
      const refused = dev.os === 'phone' ? phoneRefusal(channel, auth.arg) : null
      if (refused) throw new Error(refused)
      this.deps.guard.before(channel, auth.arg, state)
      const out = await this.deps.invoke(channel, auth.arg, { remote: { deviceId: ch.peerPub, terminal: dev.terminal, browser: dev.browser } })
      return this.deps.guard.after(channel, auth.arg, out, this.deps.state())
    } catch (error) {
      const msg = auth.ok ? 'chamada falhou' : 'chamada recusada'
      diagLog('remote', 'warn', msg, { channel, device: deviceTag(ch.peerPub), error: errorText(error) })
      throw error
    }
  }

  private readonly onTrust = (): void => {
    for (const l of [...this.live]) if (!this.deps.trust.get(l.ch.peerPub, 'client')) dropRevoked(l.ch)
  }

  private schedulePush(): void {
    if (this.pushTimer || this.stopped) return
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null
      if (this.stopped || !this.live.size) return
      const s = filterState(this.deps.state())
      for (const l of this.live) l.ch.push('state', s)
    }, PUSH_DEBOUNCE_MS)
  }
}

/** the channel does not send the close reason: the push is how the other side learns it was removed */
function dropRevoked(ch: SecureChannel): void {
  ch.push(REVOKED_TOPIC, null)
  ch.close(REMOVED)
}

function isPair(d: Uint8Array | string): boolean {
  if (typeof d !== 'string') return false
  try {
    const v: unknown = JSON.parse(d)
    return typeof v === 'object' && v !== null && (v as { t?: unknown }).t === 'pair'
  } catch { return false }
}

/** Hands the peeked first message to whoever registers onMessage next, then lets the rest follow. */
function replaying(sock: Socket, first: Uint8Array | string, attach: (cb: (d: Uint8Array | string) => void) => void): Socket {
  return {
    send: d => sock.send(d),
    close: () => sock.close(),
    onClose: cb => sock.onClose(cb),
    onMessage(cb) {
      cb(first)
      attach(cb)
    }
  }
}

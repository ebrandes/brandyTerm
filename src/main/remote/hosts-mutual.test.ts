// Pairing both ways: after one code, each computer dials the other.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { toB64 } from '../../shared/remote/crypto.ts'
import type { MachineInfo } from '../../shared/remote/machine.ts'
import type { Socket } from '../../shared/remote/protocol.ts'
import { FakeHost } from './fake-host.ts'
import { RemoteHosts, type HostsDeps } from './hosts.ts'
import { TrustStore } from './trust.ts'

const dirs: string[] = []
const cleanups: (() => void)[] = []
const tmp = (): string => { const d = fs.mkdtempSync(join(os.tmpdir(), 'hosts-mutual-')); dirs.push(d); return d }
afterEach(() => {
  for (const c of cleanups.splice(0)) c()
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const MAC: MachineInfo = { id: '11111111-1111-4111-8111-111111111111', name: 'Mac', os: 'mac' }
const WIN: MachineInfo = { id: '22222222-2222-4222-8222-222222222222', name: 'PC', os: 'windows' }
const MAC_AT = '192.168.0.5:47321'
const WIN_AT = '192.168.0.8:47400'

async function until(cond: () => boolean, what = 'condição'): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (cond()) return
    await new Promise(r => setImmediate(r))
  }
  assert.fail(`timeout: ${what}`)
}

function side(me: MachineInfo, dial: (address: string) => Socket, over: Partial<HostsDeps> = {}) {
  const dir = tmp()
  const trust = new TrustStore(dir)
  const hosts = new RemoteHosts({
    trust, own: () => trust.ownKey(), me, dial, dir,
    setTimeout: () => 0, clearTimeout: () => {}, ...over
  })
  cleanups.push(() => hosts.stop())
  hosts.start()
  const saved = (): unknown => JSON.parse(fs.readFileSync(join(dir, 'remote-hosts.json'), 'utf8'))
  return { dir, trust, hosts, saved }
}

const online = (h: RemoteHosts): boolean => h.list()[0]?.online === true

test('a mutual reply trusts the host in both roles and asks for this machine to be served, once', async () => {
  const sent: string[] = []
  let asked = 0
  let host!: FakeHost
  const spy = (address: string): Socket => {
    const s = host.dial(address)
    return { ...bind(s), send: d => { if (typeof d === 'string') sent.push(d); s.send(d) } }
  }
  const win = side(WIN, spy, { serverPort: () => 47400, onMutual: () => { asked++ } })
  const macTrust = new TrustStore(tmp())
  host = new FakeHost(macTrust, MAC, { mutual: true })
  await win.hosts.pair(MAC_AT, host.openPairing())
  const pub = toB64(macTrust.ownKey().pub)
  assert.equal(win.trust.get(pub, 'host')?.machineId, MAC.id)
  assert.equal(win.trust.get(pub, 'client')?.machineId, MAC.id)
  assert.equal(win.trust.get(pub, 'client')?.terminal, false)
  assert.equal(win.trust.get(pub, 'client')?.browser, false)
  assert.equal(asked, 1)
  assert.equal(JSON.parse(sent[0]).port, 47400)
  assert.equal(host.peer?.port, 47400)
})

test('a client that offered no port gives nothing back, even if the reply claims mutual', async () => {
  let asked = 0
  const macTrust = new TrustStore(tmp())
  const host = new FakeHost(macTrust, MAC, { claimMutual: true })
  const win = side(WIN, host.dial, { onMutual: () => { asked++ } })
  await win.hosts.pair(MAC_AT, host.openPairing())
  assert.deepEqual(win.trust.list('client'), [])
  assert.equal(asked, 0)
})

test('a mutual reply whose proof does not check out stores nothing', async () => {
  let asked = 0
  const host = new FakeHost(new TrustStore(tmp()), MAC, { mutual: true })
  host.tamper = true
  const win = side(WIN, host.dial, { serverPort: () => 47400, onMutual: () => { asked++ } })
  await assert.rejects(win.hosts.pair(MAC_AT, host.openPairing()), /não confere/)
  assert.deepEqual(win.trust.list(), [])
  assert.equal(asked, 0)
})

test('adopt() saves the dial-back address, trusts the peer as host and connects', async () => {
  const winTrust = new TrustStore(tmp())
  const winHost = new FakeHost(winTrust, WIN)
  const dialed: string[] = []
  const mac = side(MAC, a => { dialed.push(a); return winHost.dial(a) })
  winTrust.add({ pub: toB64(mac.trust.ownKey().pub), role: 'client', machineId: MAC.id, name: MAC.name, os: MAC.os })
  const pub = toB64(winTrust.ownKey().pub)
  mac.hosts.adopt({ pub, machine: WIN }, WIN_AT)
  await until(() => online(mac.hosts), 'online')
  assert.deepEqual(mac.saved(), { [WIN.id]: WIN_AT })
  assert.equal(mac.trust.get(pub, 'host')?.machineId, WIN.id)
  assert.deepEqual(dialed, [WIN_AT])
})

test('one code, both directions: each computer is online on the other and gets its state', async () => {
  const net = new Map<string, FakeHost>()
  const dial = (a: string): Socket => net.get(a)!.dial(a)
  const win = side(WIN, dial, { serverPort: () => 47400 })
  const mac = side(MAC, dial, { serverPort: () => 47321 })
  const macServer = new FakeHost(mac.trust, MAC, { mutual: true })
  const winServer = new FakeHost(win.trust, WIN)
  net.set(MAC_AT, macServer)
  net.set(WIN_AT, winServer)

  await win.hosts.pair(MAC_AT, macServer.openPairing())
  // what index.ts does with the server's onMutual
  mac.hosts.adopt(macServer.peer!, WIN_AT)

  await until(() => online(win.hosts) && online(mac.hosts), 'both online')
  await until(() => macServer.channels.length === 1 && winServer.channels.length === 1, 'both served')
  macServer.channels[0].push('state', { projects: [{ id: 'no-mac' }] })
  winServer.channels[0].push('state', { projects: [{ id: 'no-windows' }] })
  await until(() => win.hosts.states().length === 1 && mac.hosts.states().length === 1, 'states')
  assert.deepEqual(win.hosts.states(), [{ machineId: MAC.id, state: { projects: [{ id: 'no-mac' }] } }])
  assert.deepEqual(mac.hosts.states(), [{ machineId: WIN.id, state: { projects: [{ id: 'no-windows' }] } }])

  // removing "controls this machine" keeps "this machine controls it"
  mac.trust.revoke(toB64(win.trust.ownKey().pub), 'client')
  assert.equal(online(mac.hosts), true)
  assert.equal(mac.trust.list('host').length, 1)
})

/** The Socket methods other than send, still bound to the in-memory end. */
function bind(s: Socket): Omit<Socket, 'send'> {
  return { onMessage: cb => s.onMessage(cb), onClose: cb => s.onClose(cb), close: () => s.close() }
}

import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { toB64 } from '../../shared/remote/crypto.ts'
import type { DiscoveredHost, MachineInfo } from '../../shared/remote/machine.ts'
import { SEARCH_DELAY_MS, SEARCH_MS, SEARCH_PAUSE_MS } from './address-search.ts'
import type { Browse } from './browse.ts'
import { deadSocket, FakeHost } from './fake-host.ts'
import { RemoteHosts } from './hosts.ts'
import { TrustStore } from './trust.ts'

const dirs: string[] = []
const cleanups: (() => void)[] = []
const tmp = (): string => { const d = fs.mkdtempSync(join(os.tmpdir(), 'hosts-find-')); dirs.push(d); return d }
afterEach(() => {
  for (const c of cleanups.splice(0)) c()
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const me: MachineInfo = { id: '22222222-2222-4222-8222-222222222222', name: 'Eu', os: 'mac' }
const pc: MachineInfo = { id: '11111111-1111-4111-8111-111111111111', name: 'PC', os: 'windows' }
const OLD = '10.0.0.7:7000'
const NEW = '10.0.0.5:7000'

class Timers {
  items: { id: number; fn: () => void; ms: number }[] = []
  private n = 0
  setTimeout = (fn: () => void, ms: number): number => { this.items.push({ id: ++this.n, fn, ms }); return this.n }
  clearTimeout = (h: unknown): void => { this.items = this.items.filter(t => t.id !== h) }
  has(ms: number): boolean { return this.items.some(i => i.ms === ms) }
  fire(ms: number): void {
    const t = this.items.find(i => i.ms === ms)
    assert.ok(t, `timer de ${ms} ms`)
    this.items = this.items.filter(i => i !== t)
    t.fn()
  }
}

async function until(cond: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (cond()) return
    await new Promise(r => setImmediate(r))
  }
  assert.fail(`timeout: ${what}`)
}

/** A paired host that moved: nothing answers at the saved address, the host answers at NEW. */
function rig() {
  const dir = tmp()
  const trust = new TrustStore(dir)
  const hostTrust = new TrustStore(tmp())
  const host = new FakeHost(hostTrust, pc)
  trust.add({ pub: toB64(hostTrust.ownKey().pub), role: 'host', machineId: pc.id, name: pc.name, os: pc.os })
  hostTrust.add({ pub: toB64(trust.ownKey().pub), role: 'client', machineId: me.id, name: me.name, os: me.os })
  fs.writeFileSync(join(dir, 'remote-hosts.json'), JSON.stringify({ [pc.id]: OLD }))
  const spy = { browses: 0, stops: 0, up: (_h: DiscoveredHost): void => {} }
  const browse: Browse = onUp => {
    spy.browses++
    spy.up = onUp
    return { stop() { spy.stops++ } }
  }
  const timers = new Timers()
  const hosts = new RemoteHosts({
    trust, own: trust.ownKey(), me, dir, browse,
    dial: a => a === NEW ? host.dial(a) : deadSocket(),
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout
  })
  cleanups.push(() => hosts.stop())
  const saved = (): string => JSON.parse(fs.readFileSync(join(dir, 'remote-hosts.json'), 'utf8'))[pc.id]
  return { hosts, host, spy, timers, saved }
}

const found: DiscoveredHost = { machineId: pc.id, name: pc.name, os: pc.os, address: NEW }

test('a paired host whose IP changed is searched for on the network, without the pairing list open', async () => {
  const { hosts, spy, timers, saved } = rig()
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  assert.equal(spy.browses, 0, 'a short drop is left to the retries')
  timers.fire(SEARCH_DELAY_MS)
  assert.equal(spy.browses, 1)
  spy.up(found)
  await until(() => hosts.list()[0].online, 'online at the new address')
  assert.equal(hosts.list()[0].address, NEW)
  assert.equal(saved(), NEW)
  assert.equal(spy.stops, 1, 'nobody offline: the search stops')
  assert.ok(!timers.has(SEARCH_MS) && !timers.has(SEARCH_PAUSE_MS) && !timers.has(SEARCH_DELAY_MS))
})

test('while the host stays offline the search pauses and starts over with a fresh browse', async () => {
  const { hosts, spy, timers, saved } = rig()
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  timers.fire(SEARCH_DELAY_MS)
  timers.fire(SEARCH_MS)
  assert.equal(spy.stops, 1)
  timers.fire(SEARCH_PAUSE_MS)
  assert.equal(spy.browses, 2)
  assert.equal(saved(), OLD)
  hosts.stop()
  assert.equal(spy.stops, 2)
  assert.deepEqual(timers.items, [])
})

test('an announcement that cannot prove the paired key is never saved as the address', async () => {
  const { hosts, host, spy, timers, saved } = rig()
  host.down = true // something else answers where the announcement points
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  timers.fire(SEARCH_DELAY_MS)
  spy.up(found)
  await until(() => host.dials === 1 && !!hosts.list()[0]?.error, 'tried')
  assert.equal(hosts.list()[0].online, false)
  assert.equal(saved(), OLD)
})

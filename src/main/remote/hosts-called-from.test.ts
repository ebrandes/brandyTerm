import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { toB64 } from '../../shared/remote/crypto.ts'
import type { MachineInfo } from '../../shared/remote/machine.ts'
import { deadSocket, FakeHost } from './fake-host.ts'
import { RemoteHosts } from './hosts.ts'
import { TrustStore } from './trust.ts'

const dirs: string[] = []
const cleanups: (() => void)[] = []
const tmp = (): string => { const d = fs.mkdtempSync(join(os.tmpdir(), 'hosts-from-')); dirs.push(d); return d }
afterEach(() => {
  for (const c of cleanups.splice(0)) c()
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const me: MachineInfo = { id: '22222222-2222-4222-8222-222222222222', name: 'Eu', os: 'mac' }
const pc: MachineInfo = { id: '11111111-1111-4111-8111-111111111111', name: 'PC', os: 'windows' }
const OLD = '192.168.1.7:7000'
const NEW = '192.168.1.5:7000'

async function until(cond: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (cond()) return
    await new Promise(r => setImmediate(r))
  }
  assert.fail(`timeout: ${what}`)
}

/** A paired host that moved and announces nothing: it only answers at NEW. */
function rig() {
  const dir = tmp()
  const trust = new TrustStore(dir)
  const hostTrust = new TrustStore(tmp())
  const host = new FakeHost(hostTrust, pc)
  const pub = toB64(hostTrust.ownKey().pub)
  trust.add({ pub, role: 'host', machineId: pc.id, name: pc.name, os: pc.os })
  hostTrust.add({ pub: toB64(trust.ownKey().pub), role: 'client', machineId: me.id, name: me.name, os: me.os })
  fs.writeFileSync(join(dir, 'remote-hosts.json'), JSON.stringify({ [pc.id]: OLD }))
  const dials: string[] = []
  const hosts = new RemoteHosts({
    trust, own: trust.ownKey(), me, dir,
    dial: a => { dials.push(a); return a === NEW ? host.dial(a) : deadSocket() },
    setTimeout: () => 0, clearTimeout: () => {}
  })
  cleanups.push(() => hosts.stop())
  const saved = (): string => JSON.parse(fs.readFileSync(join(dir, 'remote-hosts.json'), 'utf8'))[pc.id]
  return { hosts, host, pub, dials, saved }
}

test('a paired computer that connects from a new IP is dialed there at once', async () => {
  const { hosts, pub, saved } = rig()
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  hosts.calledFrom(pub, '::ffff:192.168.1.5')
  await until(() => hosts.list()[0].online, 'online at the new address')
  assert.equal(hosts.list()[0].address, NEW)
  assert.equal(saved(), NEW)
})

test('an unknown key or an address outside the LAN changes nothing', async () => {
  const { hosts, pub, dials, saved } = rig()
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  hosts.calledFrom('another-key', '192.168.1.5')
  hosts.calledFrom(pub, '8.8.8.8')
  assert.deepEqual(dials, [OLD])
  assert.equal(hosts.list()[0].address, OLD)
  assert.equal(saved(), OLD)
})

test('a host that is already online keeps its address', async () => {
  const { hosts, pub, dials } = rig()
  hosts.start()
  await until(() => !!hosts.list()[0]?.error, 'old address fails')
  hosts.calledFrom(pub, '192.168.1.5')
  await until(() => hosts.list()[0].online, 'online')
  hosts.calledFrom(pub, '192.168.1.9')
  assert.equal(hosts.list()[0].address, NEW)
  assert.deepEqual(dials, [OLD, NEW])
})

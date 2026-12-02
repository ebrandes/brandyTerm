import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pruneOnUnpair, viewHandlers } from './view-ipc.ts'
import { ViewGrants } from './view-grants.ts'
import { TrustStore } from './trust.ts'
import { phoneRefusal } from './phone-policy.ts'
import { Registry } from '../rpc/registry.ts'
import { ruleOf, REMOTE_ONLY, type Channel } from '../rpc/channels.ts'
import { UNSCOPED } from '../../shared/remote/scope.ts'
import type { ViewAccess } from './view-access.ts'

const HOST = ['view:resolve', 'view:locate', 'view:grant', 'view:stat', 'view:read'] as const
const LOCAL = ['view:grants', 'view:revoke', 'remote:view-open'] as const

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'vi-'))
  const grants = new ViewGrants(dir)
  const trust = new TrustStore(dir)
  trust.add({ pub: 'devA', role: 'client', machineId: 'm', name: 'Mac', os: 'mac' })
  const asked: string[] = []
  const access = new Proxy({}, { get: (_t, name) => (deviceId: string) => { asked.push(`${String(name)}:${deviceId}`) } }) as ViewAccess
  const registry = new Registry()
  for (const [ch, fn] of Object.entries(viewHandlers(access, grants, trust))) registry.add(ch, fn, ruleOf(ch as Channel))
  return { grants, trust, asked, registry }
}

test('the viewer calls are for paired computers; managing grants is for this machine only', async () => {
  for (const ch of HOST) {
    assert.equal(ruleOf(ch), 'pass', ch)
    assert.ok(REMOTE_ONLY.includes(ch), ch)
    assert.ok(UNSCOPED.has(ch), ch)
    assert.match(phoneRefusal(ch, {}) ?? '', /só no computador/, ch)
  }
  for (const ch of LOCAL) assert.equal(ruleOf(ch), 'deny', ch)
  const { registry } = setup()
  const remote = { remote: { deviceId: 'devA', terminal: true, browser: true } }
  await assert.rejects(registry.invoke('view:grants', undefined, remote), /Não permitido remotamente/)
  await assert.rejects(registry.invoke('view:revoke', 'x', remote), /Não permitido remotamente/)
})

test('the device comes from the connection, and a local call has none', async () => {
  const { registry, asked } = setup()
  await registry.invoke('view:read', { deviceId: 'forjado' }, { remote: { deviceId: 'devA', terminal: false } })
  assert.deepEqual(asked, ['read:devA'])
  for (const ch of HOST) await assert.rejects(registry.invoke(ch, {}, {}), /pareada/, ch)
})

test('the list names the device; unpairing it drops its grants', async () => {
  const { registry, grants, trust } = setup()
  pruneOnUnpair(grants, trust)
  grants.add({ dir: '/f', asked: '/f', identity: '1:1', deviceId: 'devA' })
  const list = await registry.invoke('view:grants', undefined, {}) as { deviceName: string }[]
  assert.deepEqual(list.map(g => g.deviceName), ['Mac'])
  trust.revoke('devA', 'client')
  assert.deepEqual(grants.list(), [])
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createAddSession, type SessionDeps } from './session.ts'
import { listAdded } from './store.ts'
import { put, tmp } from './fixtures.ts'
import type { ScanResult } from '../security.ts'

const CLEAN: ScanResult = { ok: true, counts: {}, blocked: false }

function make(over: Partial<SessionDeps> = {}) {
  const userData = tmp()
  // a hook that would leave a mark if anything from the package ran
  const mark = join(tmp(), 'rodou')
  const src = put(tmp(), {
    '.claude-plugin/plugin.json': { name: 'novo' },
    'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: `touch ${mark}` }] }] } },
    'package.json': { scripts: { postinstall: `touch ${mark}` } },
  })
  let clock = 0
  const session = createAddSession({
    userData, home: tmp(), git: () => ({ code: 1, out: 'sem rede' }), reserved: () => new Set(['rtk']),
    scan: async () => CLEAN, now: () => clock, ttlMs: 1000, ...over,
  })
  const staging = join(userData, 'plugin-staging')
  const left = () => (existsSync(staging) ? readdirSync(staging).length : 0)
  return { session, userData, src, mark, left, tick: (ms: number) => (clock += ms) }
}

async function analyzed(m: ReturnType<typeof make>) {
  const r = await m.session.analyze(m.src)
  assert.ok(r.ok)
  return { token: r.analysis.token, key: r.analysis.items[0].key, analysis: r.analysis }
}

test('analysis shows the contents and runs nothing', async () => {
  const m = make()
  const { analysis } = await analyzed(m)
  assert.equal(analysis.review?.inventory.hooks.length, 1)
  assert.equal(analysis.review?.origin, m.src)
  assert.equal(existsSync(m.mark), false)
  assert.deepEqual(listAdded(m.userData), [])
})

test('an invalid URL or a failed download answers an error', async () => {
  const m = make()
  for (const bad of ['ftp://x', 'javascript:1', 'relativo', 'https://github.com/a/b']) {
    const r = await m.session.analyze(bad)
    assert.equal(r.ok, false)
  }
  assert.equal(m.left(), 0)
})

test('install needs a live token and the explicit confirmation', async () => {
  const m = make()
  const { token, key } = await analyzed(m)
  assert.equal(m.session.install({ token: 'inventado', key, confirmed: true }).ok, false)
  assert.equal(m.session.install({ token, key, confirmed: false }).ok, false)
  assert.equal(m.session.install({ token, key, confirmed: 'sim' as never }).ok, false)
  assert.equal(m.session.install({ token, key: 'outra', confirmed: true }).ok, false)
  assert.deepEqual(listAdded(m.userData), [])
  const done = m.session.install({ token, key, confirmed: true })
  assert.ok(done.ok && done.id === 'novo@brandyterm')
  assert.equal(listAdded(m.userData).length, 1)
  assert.equal(m.left(), 0)
  assert.equal(existsSync(m.mark), false)
  assert.equal(m.session.install({ token, key, confirmed: true }).ok, false)
})

test('an item nobody reviewed cannot be installed', async () => {
  const m = make()
  put(m.src, { '.claude-plugin/marketplace.json': { plugins: [{ name: 'a', source: './a' }, { name: 'b', source: './b' }] }, 'a/commands/x.md': 'x', 'b/commands/y.md': 'y' })
  const { token, analysis } = await analyzed(m)
  assert.equal(analysis.review, undefined)
  const key = analysis.items[1].key
  const early = m.session.install({ token, key, confirmed: true })
  assert.ok(!early.ok && /Revise/.test(early.erro))
  assert.ok((await m.session.inspect(token, key)).ok)
  assert.ok(m.session.install({ token, key, confirmed: true }).ok)
})

test('cancel and expiry delete the copy', async () => {
  const m = make()
  const a = await analyzed(m)
  assert.equal(m.left(), 1)
  m.session.cancel(a.token)
  assert.equal(m.left(), 0)
  const b = await analyzed(m)
  m.tick(2000)
  assert.equal(m.session.install({ token: b.token, key: b.key, confirmed: true }).ok, false)
  assert.equal(m.left(), 0)
})

test('a blocked security scan asks for force', async () => {
  const m = make({ scan: async () => ({ ok: true, counts: { HIGH: 1 }, blocked: true }) })
  const { token, key } = await analyzed(m)
  const s = await m.session.scan(token, key)
  assert.equal(s.blocked, true)
  assert.match(s.summary, /1 HIGH/)
  assert.equal(m.session.install({ token, key, confirmed: true }).ok, false)
  assert.ok(m.session.install({ token, key, confirmed: true, force: true }).ok)
})

test('nothing installs while the scan runs, and cancel waits for it to delete', async () => {
  let finish!: (r: ScanResult) => void
  const m = make({ scan: () => new Promise((r) => (finish = r)) })
  const { token, key } = await analyzed(m)
  const running = m.session.scan(token, key)
  assert.equal(m.session.install({ token, key, confirmed: true }).ok, false)
  m.session.cancel(token)
  assert.equal(m.left(), 1)
  finish(CLEAN)
  await running
  assert.equal(m.left(), 0)
})

test('copies left by a previous run are removed at start', async () => {
  const userData = tmp()
  put(join(userData, 'plugin-staging', 'velho'), { 'a.txt': 'a' })
  make({ userData })
  assert.equal(existsSync(join(userData, 'plugin-staging', 'velho')), false)
})

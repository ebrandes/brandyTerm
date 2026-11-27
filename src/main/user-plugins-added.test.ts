// The seam that makes an added plugin reach the threads: user-plugins.ts, with electron stubbed.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { tmp } from './plugin-add/fixtures.ts'

const data = tmp()
;(globalThis as { __userData?: string }).__userData = data
const STUB = 'export const app = { getPath: () => globalThis.__userData, isPackaged: false, getVersion: () => "0" }'
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'electron') return { url: 'stub:electron', shortCircuit: true }
    // sources import siblings without extension, as the bundler allows
    if (spec.startsWith('.') && !/\.[cm]?[jt]s$|\.json$/.test(spec)) {
      try { return next(spec + '.ts', ctx) } catch { /* a folder: fall through */ }
    }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url === 'stub:electron') return { format: 'module', source: STUB, shortCircuit: true }
    return next(url, ctx)
  }
})

const { createAddSession } = await import('./plugin-add/session.ts')
const { removeAdded } = await import('./plugin-add/store.ts')
const plugins = await import('./user-plugins.ts')

test('an added plugin is listed, reaches the threads only while on, and goes away when removed', async () => {
  const src = tmp()
  mkdirSync(join(src, '.claude-plugin'))
  mkdirSync(join(src, 'commands'))
  writeFileSync(join(src, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'brandy-fixture', version: '1.0.0' }))
  writeFileSync(join(src, 'commands', 'oi.md'), 'oi')
  const session = createAddSession({
    userData: data, home: tmp(), git: async () => ({ code: 0, out: '' }), reserved: () => new Set<string>(),
    scan: async () => ({ ok: true, counts: {}, blocked: false })
  })
  const a = await session.analyze(src)
  assert.ok(a.ok && a.analysis.review)
  const done = session.install({ token: a.analysis.token, key: a.analysis.review.key, confirmed: true })
  assert.ok(done.ok, JSON.stringify(done))
  const id = 'brandy-fixture@brandyterm'
  const mine = () => plugins.userPluginDirs(null).filter((d) => d.startsWith(data))

  plugins.loadUserPlugins()
  // "pessoal" is also generated under userData: leave only what was added
  plugins.setUserPlugin('personal', false)
  const row = plugins.userPluginsState().list.find((p) => p.id === id)
  assert.ok(row?.added)
  assert.equal(row.source, src)
  plugins.setUserPlugin(id, true)
  assert.equal(mine().length, 1)
  plugins.setUserPlugin(id, false)
  assert.equal(mine().length, 0)

  plugins.setUserPlugin(id, true)
  removeAdded(data, id)
  plugins.loadUserPlugins()
  assert.equal(plugins.userPluginsState().list.some((p) => p.id === id), false)
  assert.equal(mine().length, 0)
})

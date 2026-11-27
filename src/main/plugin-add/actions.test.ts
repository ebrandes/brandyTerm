import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createAddSession } from './session.ts'
import { install, remove, type ActionDeps } from './actions.ts'
import { listAdded } from './store.ts'
import { readList, writeList, emptyList } from '../skills/project-list.ts'
import { put, tmp } from './fixtures.ts'

function make() {
  const userData = tmp()
  const [withList, plain] = [tmp(), tmp()]
  writeList(withList, emptyList())
  const session = createAddSession({
    userData, home: tmp(), git: () => ({ code: 1, out: 'sem rede' }), reserved: () => new Set(),
    scan: async () => ({ ok: true, counts: {}, blocked: false }),
  })
  const on = new Set<string>()
  const enabled: string[] = []
  let refreshed = 0
  const deps: ActionDeps = {
    userData, session,
    setOn: (id, value) => void (value ? on.add(id) : on.delete(id)),
    refresh: () => void refreshed++,
    projects: () => [{ id: 'a', path: withList }, { id: 'b', path: plain }],
    enableIn: async (path, id) => {
      enabled.push(path)
      writeList(path, { ...emptyList(), plugins: [{ id }, { id: 'outro@loja' }] })
      return { ok: true }
    },
    log: () => {},
  }
  const src = put(tmp(), { '.claude-plugin/plugin.json': { name: 'novo' }, 'commands/a.md': 'a' })
  const analyze = async () => {
    const r = await session.analyze(src)
    assert.ok(r.ok)
    return { token: r.analysis.token, key: r.analysis.items[0].key }
  }
  return { deps, userData, withList, plain, on, enabled, analyze, refreshed: () => refreshed }
}

test('without confirmation nothing is installed or turned on', async () => {
  const m = make()
  const r = await install(m.deps, { ...(await m.analyze()), confirmed: false })
  assert.equal(r.ok, false)
  assert.deepEqual(listAdded(m.userData), [])
  assert.equal(m.on.size, 0)
  assert.equal(m.refreshed(), 0)
})

test('installing turns it on, also in the viewed project that keeps a list', async () => {
  const m = make()
  const r = await install(m.deps, { ...(await m.analyze()), confirmed: true, projectId: 'a' })
  assert.ok(r.ok && !r.aviso)
  assert.ok(m.on.has('novo@brandyterm'))
  assert.deepEqual(m.enabled, [m.withList])
  assert.equal(m.refreshed(), 1)
})

test('from another project, the message points at the lists that need the switch', async () => {
  const m = make()
  const r = await install(m.deps, { ...(await m.analyze()), confirmed: true, projectId: 'b' })
  assert.ok(r.ok && /painel Skills/.test(r.aviso ?? ''))
  assert.deepEqual(m.enabled, [])
  assert.equal(readList(m.plain).list, null)
})

test('removing turns it off, deletes the copy and cleans project lists', async () => {
  const m = make()
  await install(m.deps, { ...(await m.analyze()), confirmed: true, projectId: 'a' })
  const dir = listAdded(m.userData)[0].dir
  assert.deepEqual(remove(m.deps, 'novo@brandyterm'), { ok: true })
  assert.equal(existsSync(dir), false)
  assert.equal(m.on.size, 0)
  assert.deepEqual(readList(m.withList).list?.plugins, [{ id: 'outro@loja' }])
  assert.equal(readList(m.plain).list, null)
})

test('what the app did not install cannot be removed', () => {
  const m = make()
  m.on.add('rtk@loja')
  assert.equal(remove(m.deps, 'rtk@loja').ok, false)
  assert.ok(m.on.has('rtk@loja'))
})

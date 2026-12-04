import test from 'node:test'
import assert from 'node:assert/strict'
import { newProject, setProjectAllowAll, setProjectLook } from './project-actions.ts'
import { restoreProjects } from './restore.ts'
import type { Project } from '../shared/types.ts'

test('a new project is born with allow-all on', () => {
  const p = newProject('/tmp/repo')
  assert.deepEqual([p.name, p.path, p.demo, p.allowAll], ['repo', '/tmp/repo', false, true])
  assert.notEqual(newProject('/tmp/repo').id, p.id)
})

test('turning allow-all off is stored as false and survives save and restore', () => {
  const p = newProject('/tmp/repo')
  assert.deepEqual(setProjectAllowAll(p, false), { ok: true })
  assert.equal(p.allowAll, false)
  const loaded = JSON.parse(JSON.stringify(p)) as Project
  restoreProjects([loaded])
  assert.equal(loaded.allowAll, false)
})

test('setProjectLook valida a escolha e apaga com undefined', () => {
  const p = newProject('/tmp/repo')
  assert.equal(setProjectLook(p, { kind: 'initials', color: 9 }).ok, false)
  assert.equal(setProjectLook(p, { kind: 'initials', color: 1.5 }).ok, false)
  assert.equal(setProjectLook(p, { kind: 'x' }).ok, false)
  assert.equal(setProjectLook(p, { kind: 'set', icon: 'naoexiste' }).ok, false)
  assert.equal(setProjectLook(p, 'logo').ok, false)
  assert.equal(p.look, undefined)
  assert.deepEqual(setProjectLook(p, { kind: 'initials', text: '  abc ', color: 3 }), { ok: true })
  assert.deepEqual(p.look, { kind: 'initials', text: 'ab', color: 3 })
  assert.deepEqual(setProjectLook(p, { kind: 'initials', text: '   ' }), { ok: true })
  assert.deepEqual(p.look, { kind: 'initials' })
  assert.deepEqual(setProjectLook(p, { kind: 'set', icon: 'zap', color: 8, extra: 1 }), { ok: true })
  assert.deepEqual(p.look, { kind: 'set', icon: 'zap', color: 8 })
  assert.deepEqual(setProjectLook(p, { kind: 'logo' }), { ok: true })
  assert.deepEqual(p.look, { kind: 'logo' })
  assert.deepEqual(setProjectLook(p, undefined), { ok: true })
  assert.equal(p.look, undefined)
})

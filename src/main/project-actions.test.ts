import test from 'node:test'
import assert from 'node:assert/strict'
import { newProject, setProjectAllowAll } from './project-actions.ts'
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

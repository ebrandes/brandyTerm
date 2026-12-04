import test from 'node:test'
import assert from 'node:assert/strict'
import { restoreProjects } from './restore.ts'
import type { Project, Thread } from '../shared/types.ts'

const saved = (extra: Partial<Project>) => ({ busy: false, messages: [], threads: [], ...extra }) as unknown as Project

test('restoreProjects turns allow-all on for projects saved without a choice', () => {
  const old = saved({})
  const on = saved({ allowAll: true })
  const off = saved({ allowAll: false })
  const demo = saved({ demo: true })
  restoreProjects([old, on, off, demo])
  assert.deepEqual([old.allowAll, on.allowAll, off.allowAll, demo.allowAll], [true, true, false, undefined])
})

test('restoreProjects clears a report that was running when the app closed', () => {
  const t = { state: 'done', reporting: true, todos: [], steps: [], messages: [] } as unknown as Thread
  const p = { busy: true, messages: [], threads: [t] } as unknown as Project
  restoreProjects([p])
  assert.ok(!t.reporting)
  assert.equal(t.state, 'done')
})

test('restoreProjects ends a pause to free memory and drops the reasons a thread waited', () => {
  const thread = (extra: Partial<Thread>) => ({ todos: [], steps: [], messages: [], ...extra }) as unknown as Thread
  const parked = thread({ state: 'queued', parked: true, wait: 'memory' })
  const waiting = thread({ state: 'queued', wait: 'warming' })
  const stale = thread({ state: 'done', wait: 'memory' })
  const p = saved({ threads: [parked, waiting, stale] })
  restoreProjects([p])
  assert.deepEqual([parked.state, parked.parked, parked.wait], ['interrupted', undefined, undefined])
  assert.deepEqual([waiting.state, waiting.wait], ['interrupted', undefined])
  assert.equal(stale.wait, undefined)
})

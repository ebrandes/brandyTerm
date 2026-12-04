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

test('restoreProjects drops an invalid icon choice and keeps a valid one', () => {
  const bad = saved({ look: { kind: 'set', icon: 'nope' } as never })
  const badText = saved({ look: { kind: 'initials', text: 42 } as never })
  const good = saved({ look: { kind: 'set', icon: 'rocket', color: 3 } })
  const none = saved({})
  restoreProjects([bad, badText, good, none])
  assert.equal(bad.look, undefined)
  assert.equal(badText.look, undefined)
  assert.deepEqual(good.look, { kind: 'set', icon: 'rocket', color: 3 })
  assert.equal(none.look, undefined)
  assert.ok(!('look' in none))
})

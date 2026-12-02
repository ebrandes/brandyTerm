import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeBackground, foreignResult, BG_IDLE_MS } from './claude-background.ts'
import type { AgentEvent } from './types.ts'

const done = (text: string, ok = true) => ({ kind: 'done' as const, ok, text })
const level = (...ids: string[]) => ({ type: 'system', subtype: 'background_tasks_changed', tasks: ids.map((id) => ({ task_id: id, task_type: 'local_bash', description: `sleep ${id}` })) })
const init = { type: 'system', subtype: 'init' }

function rig(hold: (text: string) => number = () => 60_000) {
  const events: AgentEvent[] = []
  const ended: Extract<AgentEvent, { kind: 'done' }>[] = []
  const bg = claudeBackground({ onEvent: (e) => events.push(e), end: (d) => ended.push(d), hold })
  return { bg, events, ended }
}

test('a result with a live background task does not end the run; the next one does, with its own text', () => {
  const r = rig()
  r.bg.observe(level('a'))
  assert.equal(r.bg.result(done('continuo depois')), undefined)
  assert.equal(r.bg.held(), true)
  assert.deepEqual(r.events, [{ kind: 'progress', id: 'bg:a', label: 'em segundo plano: sleep a' }])
  // the order the CLI uses: the set empties, then it opens a turn of its own
  r.bg.observe(level())
  r.bg.observe(init)
  assert.deepEqual(r.bg.result(done('pronto')), done('pronto'))
  assert.deepEqual(r.events.at(-1), { kind: 'progress', id: 'bg:a', done: true })
  assert.deepEqual(r.ended, [])
})

test('without background work, with ambient tasks only, on a failure or without hold, the result ends the run', () => {
  const a = rig()
  assert.deepEqual(a.bg.result(done('x')), done('x'))
  a.bg.observe({ ...level(), tasks: [{ task_id: 'w', description: 'watcher', ambient: true }] })
  assert.deepEqual(a.bg.result(done('x')), done('x'))
  a.bg.observe(level('a'))
  assert.deepEqual(a.bg.result(done('', false)), done('', false))
  const b = claudeBackground({ onEvent: () => {}, end: () => {} })
  b.observe(level('a'))
  assert.deepEqual(b.result(done('x')), done('x'))
})

test('hold 0 ends at once and says what was still running', () => {
  const r = rig(() => 0)
  r.bg.observe(level('a'))
  assert.deepEqual(r.bg.result(done('x')), { ...done('x'), background: ['sleep a'] })
})

test('an expired hold or a release ends with the held answer and what was still running', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const r = rig()
  r.bg.observe(level('a'))
  r.bg.result(done('x'))
  t.mock.timers.tick(60_000)
  assert.deepEqual(r.ended, [{ ...done('x'), background: ['sleep a'] }])
  assert.equal(r.bg.held(), false)
  const s = rig()
  s.bg.observe(level('b'))
  s.bg.result(done('y'))
  s.bg.release()
  s.bg.release()
  assert.deepEqual(s.ended, [{ ...done('y'), background: ['sleep b'] }])
})

test('a turn the CLI opens stops the clocks; an empty one keeps the earlier text', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const r = rig()
  r.bg.observe(level('a'))
  r.bg.result(done('x'))
  r.bg.observe(level())
  r.bg.observe({ type: 'assistant', parent_tool_use_id: null })
  t.mock.timers.tick(3_600_000)
  assert.deepEqual(r.ended, [])
  assert.deepEqual(r.bg.result(done('')), done('x'))
})

test('tasks gone and no turn opening: the held answer ends the run', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const r = rig()
  r.bg.observe(level('a'))
  r.bg.result(done('x'))
  r.bg.observe(level())
  // what a subagent says is not a turn of ours
  r.bg.observe({ type: 'assistant', parent_tool_use_id: 'sub' })
  t.mock.timers.tick(BG_IDLE_MS)
  assert.deepEqual(r.ended, [done('x')])
})

test('a CLI without the level signal is followed by the task bookends', () => {
  const r = rig()
  r.bg.observe({ type: 'system', subtype: 'task_started', task_id: 'f', description: 'em primeiro plano', is_backgrounded: false })
  r.bg.observe({ type: 'system', subtype: 'task_started', task_id: 'a', description: 'build', is_backgrounded: true })
  assert.equal(r.bg.result(done('x')), undefined)
  r.bg.observe({ type: 'system', subtype: 'task_notification', task_id: 'a', status: 'completed' })
  assert.deepEqual(r.bg.result(done('y')), done('y'))
  r.bg.observe({ type: 'system', subtype: 'task_updated', task_id: 'f', patch: { is_backgrounded: true } })
  assert.equal(r.bg.result(done('z')), undefined)
  r.bg.dispose()
})

test('a session that dies while held keeps the answer; after dispose nothing fires', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const r = rig()
  r.bg.observe(level('a'))
  r.bg.result(done('x'))
  assert.deepEqual(r.bg.abandon(), { ...done('x'), background: ['sleep a'] })
  r.bg.result(done('x'))
  r.bg.dispose()
  t.mock.timers.tick(3_600_000)
  assert.deepEqual(r.ended, [])
  assert.equal(r.bg.abandon(), undefined)
})

// as seen resuming a session closed with a background task: an empty result comes before ours
test('the result of an old task notice is not the answer to what was sent', () => {
  const sent = new Set(['u1'])
  assert.equal(foreignResult({ origin: { kind: 'task-notification' } }, sent), true)
  assert.equal(foreignResult({ user_message_uuids: ['other'] }, sent), true)
  assert.equal(foreignResult({ user_message_uuids: ['u1'] }, sent), false)
  assert.equal(foreignResult({ user_message_uuids: ['u1'], origin: { kind: 'task-notification' } }, sent), false)
  assert.equal(foreignResult({}, sent), false)
})

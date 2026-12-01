import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectStall, IGNORED_MS, LOOP_REPEATS, NO_PROGRESS_ACTIONS, NO_PROGRESS_MS, STALL_MS, type WatchInput } from './thread-watch.ts'

const now = 10_000_000
const healthy: WatchInput = { now, approval: false, aliveAt: now, progressAt: now, actions: 0, repeat: { label: '', count: 0 } }
const kind = (over: Partial<WatchInput>) => detectStall({ ...healthy, ...over })?.kind

test('a run that signals and moves on is left alone', () => {
  assert.equal(kind({}), undefined)
})

test('silence from the agent, from the threshold on', () => {
  assert.equal(kind({ aliveAt: now - STALL_MS + 1 }), undefined)
  assert.equal(kind({ aliveAt: now - STALL_MS }), 'sem-sinal')
})

test('the same action repeated is a loop, and the warning names it', () => {
  assert.equal(kind({ repeat: { label: 'Read a.ts', count: LOOP_REPEATS - 1 } }), undefined)
  const found = detectStall({ ...healthy, repeat: { label: 'Read a.ts', count: LOOP_REPEATS } })!
  assert.equal(found.kind, 'loop')
  assert.ok(found.detail.includes('Read a.ts') && found.detail.includes(String(LOOP_REPEATS)))
})

test('many actions with no text nor plan change for long is no progress', () => {
  const stale = { progressAt: now - NO_PROGRESS_MS }
  assert.equal(kind({ ...stale, actions: NO_PROGRESS_ACTIONS }), 'sem-progresso')
  assert.equal(kind({ progressAt: now - NO_PROGRESS_MS + 1, actions: NO_PROGRESS_ACTIONS }), undefined)
})

test('one long command is not a lack of progress', () => {
  assert.equal(kind({ progressAt: now - 3 * NO_PROGRESS_MS, actions: 1 }), undefined)
})

test('a user message waiting too long is reported as ignored', () => {
  assert.equal(kind({ queuedSince: now - IGNORED_MS }), undefined)
  assert.equal(kind({ queuedSince: now - IGNORED_MS - 1 }), 'mensagem-ignorada')
})

test('waiting for the approval of the user is never a stall', () => {
  assert.equal(kind({ approval: true, aliveAt: 0, queuedSince: 0, repeat: { label: 'x', count: 99 } }), undefined)
})

test('priority: silence, then loop, then the ignored message, then no progress', () => {
  const all = { repeat: { label: 'x', count: LOOP_REPEATS }, queuedSince: 0, progressAt: 0, actions: 99 }
  assert.equal(kind({ ...all, aliveAt: 0 }), 'sem-sinal')
  assert.equal(kind(all), 'loop')
  assert.equal(kind({ ...all, repeat: { label: 'x', count: 1 } }), 'mensagem-ignorada')
})

test('a process showing signs of life is not "sem sinal"; one without them is', () => {
  assert.equal(kind({ aliveAt: now - STALL_MS, life: { active: true, work: false } }), undefined)
  assert.equal(kind({ aliveAt: now - STALL_MS, life: { active: false, work: false } }), 'sem-sinal')
})

test('with work behind the calls a loop takes three times as long to call, and progress is not asked for', () => {
  const life = { active: true, work: true }
  assert.equal(kind({ life, repeat: { label: 'x', count: LOOP_REPEATS * 3 - 1 } }), undefined)
  assert.equal(kind({ life, repeat: { label: 'x', count: LOOP_REPEATS * 3 } }), 'loop')
  assert.equal(kind({ life, progressAt: now - NO_PROGRESS_MS, actions: 99 }), undefined)
})

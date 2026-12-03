import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyThreadPick } from './thread-pick.ts'
import type { Thread } from '../shared/types.ts'

const thread = (over: Partial<Thread> = {}) => ({ agent: 'claude', model: 'opus', effort: 'low', ...over }) as Thread

test('a prefix of the thread agent changes model and effort and leaves the text', () => {
  const t = thread({ plan: { model: 'fable', effort: 'medium' } })
  assert.deepEqual(applyThreadPick(t, '!fable-max continue', false), { text: 'continue' })
  assert.deepEqual([t.model, t.effort, t.plan], ['fable', 'max', { model: 'fable', effort: 'medium' }])
})

test('codex keeps the CLI default model; neon carries the effort in the id', () => {
  const c = thread({ agent: 'codex', model: undefined })
  applyThreadPick(c, '!codex-xhigh x', false)
  assert.deepEqual([c.model, c.effort], [undefined, 'xhigh'])
  const g = thread({ agent: 'antigravity', model: undefined })
  applyThreadPick(g, '!neon-high x', false)
  assert.deepEqual([g.model, g.effort], ['gemini-4-neon-high', 'high'])
})

test('a bad or foreign prefix is an error and changes nothing', () => {
  const t = thread()
  assert.match(applyThreadPick(t, '!codex-high x', false).error!, /Esta thread é do Claude/)
  assert.match(applyThreadPick(t, '!opus-ultra x', false).error!, /não vale/)
  assert.deepEqual([t.model, t.effort], ['opus', 'low'])
})

test('commands, older shortcuts and plain text pass untouched; files alone are a message', () => {
  const t = thread()
  for (const text of ['oi', '/compact', '!plano faz', '!!']) assert.deepEqual(applyThreadPick(t, text, false), { text })
  assert.deepEqual(applyThreadPick(t, '!haiku-low', true), { text: '' })
  assert.deepEqual(applyThreadPick(undefined, '!haiku-low x', false), { text: '!haiku-low x' })
})

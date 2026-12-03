import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takeChoices, takeWaiting, threadProblem } from './thread-pick.ts'
import { enqueueMessage, holdAll } from './message-queue.ts'
import type { Thread } from '../shared/types.ts'

const thread = (over: Partial<Thread> = {}) => ({ agent: 'claude', model: 'opus', effort: 'low', ...over }) as Thread
const user = (text: string) => ({ text, byUser: true })

test('the choice of a message going out changes model and effort, leaves the text and ends a plan', () => {
  const t = thread({ plan: { model: 'fable', effort: 'medium' } })
  assert.deepEqual(takeChoices(t, [user('!fable-max continue')]), { texts: ['continue'], endedPlan: true })
  assert.deepEqual([t.model, t.effort, t.plan!.done], ['fable', 'max', true])
})

test('messages leaving together: the latest choice holds', () => {
  const t = thread()
  assert.deepEqual(takeChoices(t, [user('!haiku-low um'), user('dois'), user('!fable-max três')]).texts, ['um', 'dois', 'três'])
  assert.deepEqual([t.model, t.effort], ['fable', 'max'])
})

test('codex keeps the CLI default model; neon carries the effort in the id', () => {
  const c = thread({ agent: 'codex', model: undefined })
  takeChoices(c, [user('!codex-xhigh x')])
  assert.deepEqual([c.model, c.effort], [undefined, 'xhigh'])
  const g = thread({ agent: 'antigravity', model: undefined })
  takeChoices(g, [user('!neon-high x')])
  assert.deepEqual([g.model, g.effort], ['gemini-4-neon-high', 'high'])
})

test('a bad or foreign prefix is a problem', () => {
  assert.match(threadProblem(thread(), '!codex-high x', false)!, /Esta thread é do Claude/)
  assert.match(threadProblem(thread(), '!opus-ultra x', false)!, /não vale/)
  assert.equal(threadProblem(thread(), '!opus-high x', false), undefined)
})

test('commands, plain text and what the user did not write pass untouched', () => {
  const t = thread()
  const items = [user('oi'), user('!plano faz'), user('!!'), { text: '!haiku-low x' }, { text: '!haiku-low x', byUser: true, raw: true }]
  assert.deepEqual(takeChoices(t, items).texts, items.map((i) => i.text))
  assert.deepEqual(takeChoices(t, [user('!haiku-low')]).texts, [''])
})

test('a waiting choice is taken without moving the line; one not sent is not', () => {
  const t = thread()
  enqueueMessage(t, { text: '!haiku-high x', byUser: true })
  takeWaiting(t)
  assert.deepEqual([t.model, t.effort, t.queued!.length], ['haiku', 'high', 1])
  const h = thread()
  enqueueMessage(h, { text: '!haiku-high x', byUser: true })
  holdAll(h)
  takeWaiting(h)
  assert.equal(h.model, 'opus')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chipPlan, latestLinks, planOpen, togglePlan } from './chip-plan.ts'
import type { Message, Thread, Todo } from '../../shared/types.ts'

const todos: Todo[] = [
  { text: 'Ler', status: 'completed' },
  { text: 'Medir', status: 'in_progress' },
  { text: 'Testar', status: 'pending' }
]
const thread = (extra: Partial<Thread> = {}) => ({ id: 'a', state: 'running', todos, steps: [], ...extra }) as unknown as Thread
const msg = (id: string, extra: Partial<Message> = {}) => ({ id, author: 'coordinator', text: '', time: '10:00', ...extra }) as Message

test('a thread without a plan has no sublevel', () => {
  assert.equal(chipPlan(thread({ todos: [] })), null)
})

test('a running plan shows the count, the current step and spins only that step', () => {
  const view = chipPlan(thread())!
  assert.equal(view.phase, 'running')
  assert.deepEqual([view.done, view.total, view.current], [1, 3, 'Medir'])
  assert.deepEqual(view.steps.map((s) => s.icon), ['done', 'spin', 'idle'])
  assert.deepEqual(view.steps.map((s) => s.status), ['completed', 'in_progress', 'pending'])
  assert.ok(view.live)
})

test('nothing spins unless the thread is really executing', () => {
  const cases: [Partial<Thread>, string, boolean][] = [
    [{ approval: { id: 'x' } as unknown as Thread['approval'] }, 'waiting', true],
    [{ state: 'waiting' }, 'waiting', true],
    [{ state: 'queued' }, 'queued', true],
    [{ state: 'failed' }, 'stopped', false],
    [{ state: 'interrupted' }, 'stopped', false],
    [{ state: 'cancelled' }, 'stopped', false],
    [{ state: 'done' }, 'finished', false],
    [{ state: 'done', pending: 'falta publicar' }, 'waiting', false],
    [{ state: 'waiting', retired: { at: 'x' } as unknown as Thread['retired'] }, 'stopped', false]
  ]
  for (const [extra, phase, live] of cases) {
    const view = chipPlan(thread(extra))!
    assert.equal(view.phase, phase, JSON.stringify(extra))
    assert.equal(view.live, live, JSON.stringify(extra))
    assert.ok(view.steps.every((s) => s.icon !== 'spin'), JSON.stringify(extra))
  }
})

test('a step the work came back to is marked until it is done again', () => {
  const again = [{ text: 'Ler', status: 'completed', again: 1 }, { text: 'Medir', status: 'in_progress', again: 1 }] as unknown as Todo[]
  assert.deepEqual(chipPlan(thread({ todos: again }))!.steps.map((s) => s.again), [false, true])
})

test('live plans start open, ended ones collapsed, and the choice is remembered', () => {
  assert.equal(planOpen('open-1', true), true)
  assert.equal(planOpen('open-1', false), false)
  togglePlan('open-1', true)
  assert.equal(planOpen('open-1', true), false)
  assert.equal(planOpen('open-2', true), true)
  // collapsing a live plan says nothing about the finished one, and the other way around
  assert.equal(planOpen('open-1', false), false)
  togglePlan('open-1', false)
  assert.equal(planOpen('open-1', false), true)
  assert.equal(planOpen('open-1', true), false)
})

test('a thread linked by several messages keeps the plan under the last chip only', () => {
  const messages = [msg('m1', { threads: ['a', 'b'] }), msg('m2'), msg('m3', { threads: ['a'] })]
  const links = latestLinks(messages)
  assert.equal(links.get('a'), 'm3')
  assert.equal(links.get('b'), 'm1')
})

test('system notes draw no chip, so they do not take the plan away', () => {
  const messages = [msg('m1', { threads: ['a'] }), msg('m2', { author: 'system', threads: ['a'] })]
  assert.equal(latestLinks(messages).get('a'), 'm1')
})

test('the links of the same list are worked out once', () => {
  const messages = [msg('m1', { threads: ['a'] })]
  assert.equal(latestLinks(messages), latestLinks(messages))
  assert.notEqual(latestLinks([...messages]), latestLinks(messages))
})

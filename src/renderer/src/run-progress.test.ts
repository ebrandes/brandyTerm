import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loopNote, panelAnchor, runProgress } from './run-progress.ts'
import type { Message, Thread, Todo } from '../../shared/types.ts'

const msg = (author: Message['author'], extra: Partial<Message> = {}) => ({ id: author, author, text: 'x', at: '', ...extra }) as Message
const planned = { model: 'fable', effort: 'medium' as const }
const goal = msg('coordinator')
const plan = msg('agent', { plan: true })
const reply = msg('agent')

const thread = (extra: Partial<Thread> = {}) => ({ state: 'running', todos: [], steps: [], ...extra }) as unknown as Thread
const todos = (...status: Todo['status'][]): Todo[] => status.map((s, i) => ({ text: `etapa ${i + 1}`, status: s }))

test('a thread running its plan shows the panel below the plan, not above it', () => {
  assert.equal(panelAnchor([goal, plan], true), 1)
})

test('while running the panel is always last, even after a system notice', () => {
  assert.equal(panelAnchor([goal, msg('system')], true), 1)
  assert.equal(panelAnchor([goal, reply], true), 1)
})

test('after the run the panel stays between the request or plan and the answer', () => {
  assert.equal(panelAnchor([goal], false), 0)
  assert.equal(panelAnchor([goal, plan, reply], false), 1)
  assert.equal(panelAnchor([goal, reply, msg('system')], false), 0)
  assert.equal(panelAnchor([goal, plan, reply, msg('user'), reply], false), 3)
})

test('no request and no plan: no anchor', () => {
  assert.equal(panelAnchor([], true), -1)
  assert.equal(panelAnchor([], false), -1)
  assert.equal(panelAnchor([reply], false), -1)
})

test('steps, N/M and the current step come from the todos, as on the overview card', () => {
  const t = thread({ todos: todos('completed', 'in_progress', 'pending', 'pending', 'pending'), note: 'etapa 2' })
  const r = runProgress(t)
  assert.deepEqual([r.running, r.done, r.total, r.current], [true, 1, 5, 'etapa 2'])
  assert.equal(r.steps, t.steps)
})

test('the activity is the latest action, shown next to the current step', () => {
  const r = runProgress(thread({ todos: todos('in_progress'), note: 'etapa 1', steps: ['Read a.ts', '↳ Agente Explore · Grep foo'] }))
  assert.equal(r.now, '↳ Agente Explore · Grep foo')
})

test('the call still open wins over a later step, with its start and the last activity', () => {
  const tool = { id: 'a', label: '$ render', since: '2026-11-27T04:00:00.000Z' }
  const r = runProgress(thread({ steps: ['$ render', 'Read log'], tool, activityAt: '2026-11-27T04:01:00.000Z' }))
  assert.deepEqual([r.now, r.tool, r.activityAt], ['$ render', tool, '2026-11-27T04:01:00.000Z'])
  assert.equal(runProgress(thread({ state: 'done', tool })).tool, undefined)
})

test('with no action yet the activity is the note, unless it only repeats the current step', () => {
  assert.equal(runProgress(thread({ note: 'Iniciando…' })).now, 'Iniciando…')
  assert.equal(runProgress(thread({ todos: todos('in_progress'), note: 'etapa 1' })).now, undefined)
  assert.equal(runProgress(thread()).now, undefined)
})

test('planning lasts until the plan phase is done', () => {
  assert.equal(runProgress(thread({ plan: planned })).planning, true)
  assert.equal(runProgress(thread({ plan: { ...planned, done: true } })).planning, false)
  assert.equal(runProgress(thread()).planning, false)
})

test('a thread that stopped has nothing running', () => {
  for (const state of ['done', 'failed', 'waiting', 'queued'] as Thread['state'][]) {
    const r = runProgress(thread({ state, plan: planned, steps: ['Bash ls'], note: 'fim' }))
    assert.deepEqual([r.running, r.planning, r.now], [false, false, undefined])
  }
})

test('waiting for a permission is not running: the amber card speaks, nothing spins', () => {
  const r = runProgress(thread({ approval: { id: 'a' } as Thread['approval'], todos: todos('in_progress') }))
  assert.deepEqual([r.running, r.spinning, r.now], [true, false, undefined])
  assert.equal(runProgress(thread()).spinning, true)
})

test('a step that came back says so, how many times, from where and why', () => {
  const x: Todo = { text: 'animar', status: 'in_progress', again: 2, from: 'Revisar', why: 'som atrasado' }
  assert.equal(loopNote(x), 'retomada (2ª vez) · voltou de "Revisar" · motivo: som atrasado')
  assert.equal(loopNote({ text: 'animar', status: 'pending', again: 1 }), 'retomada')
})

test('a long step name is cut in the note', () => {
  const note = loopNote({ text: 'a', status: 'in_progress', again: 1, from: 'y'.repeat(200) })
  assert.equal(note, `retomada · voltou de "${'y'.repeat(59)}…"`)
})

test('a step that never came back, or is done again, has no note', () => {
  assert.equal(loopNote({ text: 'a', status: 'in_progress' }), undefined)
  assert.equal(loopNote({ text: 'a', status: 'completed', again: 1 }), undefined)
})

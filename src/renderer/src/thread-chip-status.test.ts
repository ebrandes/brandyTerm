import { test } from 'node:test'
import assert from 'node:assert/strict'
import { threadStatus } from './thread-state-label.ts'
import { meterView } from './memory-meter-view.ts'
import type { Project, Thread } from '../../shared/types.ts'
import type { MemoryView } from '../../shared/memory-admit.ts'

const thread = (extra: Partial<Thread> = {}) => ({ id: 't1', title: 'Auth', state: 'queued', ...extra }) as unknown as Thread

test('a queued thread says why it waits', () => {
  const label = (t: Partial<Thread>) => threadStatus(thread(t)).label
  assert.equal(label({ after: { id: 'x', title: 'Autora' } }), 'espera “Autora”')
  assert.equal(label({ wait: 'memory' }), 'na fila · memória cheia')
  assert.equal(label({ wait: 'warming' }), 'na fila · iniciando outra')
  assert.equal(label({ wait: 'unknown-cap' }), 'na fila')
  assert.equal(label({ parked: true, wait: 'memory' }), 'pausada · memória')
  assert.equal(label({}), 'na fila')
})

test('a wait reason wins over an `after` whose thread is over', () => {
  assert.equal(threadStatus(thread({ wait: 'memory', after: { id: 'x', title: 'Velha' } })).label, 'na fila · memória cheia')
})

test('other states keep their labels', () => {
  assert.equal(threadStatus(thread({ state: 'running', wait: 'memory' })).label, 'rodando')
})

const th = (id: string, title: string, state = 'running') => ({ id, title, state }) as unknown as Thread
const projects = [{ id: 'p', name: 'App', threads: [th('a', 'Leve'), th('b', 'Pesada'), th('c', 'Fila', 'queued')] }] as unknown as Project[]
const view = (extra: Partial<MemoryView>): MemoryView => ({
  level: 'ok', totalMB: 16384, availableMB: 8192, threads: [{ threadId: 'b', mb: 3072 }, { threadId: 'a', mb: 512 }], ...extra
})

test('the meter shows the same percent as the manager and lists threads heaviest first', () => {
  const v = meterView(view({ availableMB: 1000 }), projects)
  assert.equal(v.label, '6% livre')
  assert.deepEqual(v.rows.map((r) => [r.title, r.project, r.gb]), [['Pesada', 'App', '3,0 GB'], ['Leve', 'App', '0,5 GB']])
})

test('the park button is offered only in critical, for the heaviest running thread', () => {
  assert.equal(meterView(view({ level: 'tight' }), projects).parkable, undefined)
  assert.equal(meterView(view({ level: 'ok' }), projects).parkable, undefined)
  assert.equal(meterView(view({ level: 'critical', availableMB: 1000 }), projects).parkable?.threadId, 'b')
})

test('without a reading the meter says so', () => {
  const v = meterView(view({ level: 'unknown', totalMB: 0, availableMB: 0 }), projects)
  assert.equal(v.label, 'sem leitura')
  assert.equal(v.free, null)
  assert.equal(v.parkable, undefined)
})

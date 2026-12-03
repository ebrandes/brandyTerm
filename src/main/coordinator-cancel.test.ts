import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CANCELLED, CoordinatorRuns, cancelCoordinator, coordinatorFailed, type CancelHost } from './coordinator-cancel.ts'
import { enqueueMessage } from './message-queue.ts'
import type { Message, Project } from '../shared/types.ts'

function handle() {
  const h = { cancels: 0, cancel: () => void h.cancels++ }
  return h
}

function rig(busy: boolean) {
  const p = { id: 'p', busy, messages: [] as Message[], threads: [] } as unknown as Project
  const errors: string[] = []
  let touches = 0
  const engine: CancelHost = {
    coord: new CoordinatorRuns(),
    project: (id) => (id === p.id ? p : undefined),
    msg: (author, text, extra) => ({ id: 'm', author, time: '', text, ...extra }),
    fail: (_p, text) => void errors.push(text),
    touch: () => void touches++
  }
  return { p, engine, errors, touches: () => touches }
}

test('cancel ends the tracked run once and marks the project stopped', () => {
  const runs = new CoordinatorRuns()
  const h = handle()
  runs.track('p', h)
  runs.cancel('p')
  assert.equal(h.cancels, 1)
  assert.equal(runs.stopped('p'), true)
  assert.equal(runs.stopped('other'), false)
})

test('cancel without a run (routing phase) only marks, and the next job starts clean', () => {
  const runs = new CoordinatorRuns()
  runs.cancel('p')
  assert.equal(runs.stopped('p'), true)
  runs.begin('p')
  assert.equal(runs.stopped('p'), false)
})

test('releasing an old run keeps the newer one cancellable', () => {
  const runs = new CoordinatorRuns()
  const old = handle()
  const next = handle()
  runs.track('p', old)
  runs.track('p', next)
  runs.release('p', old)
  runs.cancel('p')
  assert.deepEqual([old.cancels, next.cancels], [0, 1])
})

test('a released run is not cancelled', () => {
  const runs = new CoordinatorRuns()
  const h = handle()
  runs.track('p', h)
  runs.release('p', h)
  runs.cancel('p')
  assert.equal(h.cancels, 0)
})

test('cancelling an idle or unknown coordinator does nothing', () => {
  const s = rig(false)
  cancelCoordinator(s.engine, 'p')
  cancelCoordinator(s.engine, 'nope')
  assert.equal(s.engine.coord.stopped('p'), false)
  assert.equal(s.touches(), 0)
})

test('cancelling a busy coordinator stops its run', () => {
  const s = rig(true)
  const h = handle()
  s.engine.coord.track('p', h)
  enqueueMessage(s.p, { text: 'depois', attachments: [] })
  cancelCoordinator(s.engine, 'p')
  assert.equal(h.cancels, 1)
  assert.equal(s.touches(), 1)
  assert.equal(s.p.queued?.[0].state, 'held')
})

test('a cancelled turn posts a plain note and holds the queued messages', () => {
  const s = rig(true)
  enqueueMessage(s.p, { text: 'depois', attachments: [] })
  coordinatorFailed(s.engine, s.p, CANCELLED)
  assert.deepEqual(s.p.messages.map((m) => [m.author, m.text, m.isError]), [['system', 'Pedido cancelado.', undefined]])
  assert.equal(s.errors.length, 0)
  assert.equal(s.p.queued?.[0].state === 'queued', false)
})

test('a real failure is still reported as an error', () => {
  const s = rig(true)
  coordinatorFailed(s.engine, s.p, 'claude: caiu')
  assert.deepEqual(s.errors, ['O coordenador falhou. claude: caiu'])
})

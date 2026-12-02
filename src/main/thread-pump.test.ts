import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pumpThreads, type PumpHost } from './thread-pump.ts'
import { MAX_ACTIVE_THREADS } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import type { Project, Thread } from '../shared/types.ts'

const mk = (id: string, state: Thread['state']) => ({ id, title: id, state, note: '' }) as unknown as Thread
const proj = (threads: Thread[]) => ({ id: 'p', name: 'Demo', threads }) as unknown as Project

function rig(threads: Thread[], opts: { held?: string[]; withHandle?: string[]; throwOn?: string[] } = {}) {
  const p = proj(threads)
  const handles = new Map<string, RunHandle>()
  for (const t of threads) {
    if (t.state !== 'running' || (opts.withHandle && !opts.withHandle.includes(t.id))) continue
    handles.set(t.id, { done: Promise.resolve(), cancel() {}, held: () => !!opts.held?.includes(t.id) })
  }
  const started: string[] = []
  const failed: string[] = []
  let touches = 0
  const host: PumpHost = {
    handles,
    start: (_p, t) => {
      if (opts.throwOn?.includes(t.id)) throw new Error('boom')
      started.push(t.id)
      t.state = 'running'
      handles.set(t.id, { done: Promise.resolve(), cancel() {}, held: () => false })
    },
    fail: (_p, _text, t) => void failed.push(t!.id),
    touch: () => void touches++
  }
  return { p, host, started, failed, touches: () => touches, handles }
}

test('the ceiling is four', () => assert.equal(MAX_ACTIVE_THREADS, 4))

test('six queued, none running: four start and two wait', () => {
  const r = rig(Array.from({ length: 6 }, (_, i) => mk(`q${i}`, 'queued')))
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['q0', 'q1', 'q2', 'q3'])
  assert.equal(r.p.threads.filter((t) => t.state === 'queued').length, 2)
  assert.equal(r.touches(), 1)
})

test('four running and one queued: it waits, and starts when one finishes', () => {
  const r = rig([...['a', 'b', 'c', 'd'].map((i) => mk(i, 'running')), mk('e', 'queued')])
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, [])
  r.p.threads[0].state = 'done'
  r.handles.delete('a')
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['e'])
})

test('two accepted threads start even when two running ones only wait on background tasks', () => {
  const r = rig([mk('a', 'running'), mk('b', 'running'), mk('n1', 'queued'), mk('n2', 'queued')], { held: ['a', 'b'] })
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['n1', 'n2'])
})

test('a thread waiting on background tasks keeps its state', () => {
  const r = rig([mk('a', 'running')], { held: ['a'] })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].state, 'running')
})

test('a start that throws fails that thread and the next one still starts', () => {
  const r = rig([mk('x', 'queued'), mk('y', 'queued')], { throwOn: ['x'] })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].state, 'failed')
  assert.match(r.p.threads[0].note ?? '', /boom/)
  assert.deepEqual(r.failed, ['x'])
  assert.deepEqual(r.started, ['y'])
})

test('a failed start does not take a slot', () => {
  const r = rig(Array.from({ length: 5 }, (_, i) => mk(`q${i}`, 'queued')), { throwOn: ['q0'] })
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['q1', 'q2', 'q3', 'q4'])
})

test('running without a handle counts as active', () => {
  const r = rig([mk('a', 'running'), mk('b', 'running'), mk('c', 'running'), mk('d', 'running'), mk('e', 'queued')], { withHandle: [] })
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, [])
})

test('waiting for approval still holds its slot', () => {
  const r = rig([mk('a', 'running'), mk('b', 'running'), mk('c', 'running'), mk('d', 'running'), mk('e', 'queued')])
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, [])
})

test('a queued thread that waits for another is skipped, and the wake hook runs first', () => {
  const r = rig([mk('a', 'running'), mk('b', 'queued'), mk('c', 'queued')])
  let woke = -1
  r.host.wake = (_p, active) => ((woke = active), active)
  r.host.blocked = (_p, t) => t.id === 'b'
  pumpThreads(r.host, r.p)
  assert.equal(woke, 1)
  assert.deepEqual(r.started, ['c'])
})

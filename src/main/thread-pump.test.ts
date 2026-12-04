import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pumpThreads, runningCount, type AdmitResult, type PumpHost } from './thread-pump.ts'
import { MAX_TASKS_PER_TURN } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import type { Project, Thread } from '../shared/types.ts'

const mk = (id: string, state: Thread['state']) => ({ id, title: id, state, note: '' }) as unknown as Thread
const proj = (threads: Thread[], id = 'p') => ({ id, name: 'Demo', threads }) as unknown as Project

/** `admit` gets the number of the call (from 1); by default every start is admitted */
function rig(threads: Thread[], opts: { held?: string[]; throwOn?: string[]; admit?: (call: number) => AdmitResult } = {}) {
  const p = proj(threads)
  const handles = new Map<string, RunHandle>()
  for (const t of threads) {
    if (t.state !== 'running') continue
    handles.set(t.id, { done: Promise.resolve(), cancel() {}, held: () => !!opts.held?.includes(t.id) })
  }
  const started: string[] = []
  const told: string[] = []
  const failed: string[] = []
  let calls = 0
  let touches = 0
  const host: PumpHost = {
    handles,
    admit: () => (opts.admit ?? (() => ({ ok: true }) as const))(++calls),
    start: (_p, t) => {
      if (opts.throwOn?.includes(t.id)) throw new Error('boom')
      started.push(t.id)
      t.state = 'running'
      handles.set(t.id, { done: Promise.resolve(), cancel() {}, held: () => false })
    },
    started: (t) => void told.push(t.id),
    fail: (_p, _text, t) => void failed.push(t!.id),
    touch: () => void touches++
  }
  return { p, host, started, told, failed, calls: () => calls, touches: () => touches, handles }
}

const refuseFrom = (n: number, reason: 'memory' | 'warming' = 'memory') => (call: number): AdmitResult => (call >= n ? { ok: false, reason } : { ok: true })

test('a turn still opens at most four', () => assert.equal(MAX_TASKS_PER_TURN, 4))

test('six queued and every start admitted: all six start', () => {
  const r = rig(Array.from({ length: 6 }, (_, i) => mk(`q${i}`, 'queued')))
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['q0', 'q1', 'q2', 'q3', 'q4', 'q5'])
  assert.deepEqual(r.told, r.started)
  assert.equal(r.touches(), 1)
})

test('the third start refused for memory: two start and the rest wait for memory', () => {
  const r = rig(Array.from({ length: 5 }, (_, i) => mk(`q${i}`, 'queued')), { admit: refuseFrom(3) })
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['q0', 'q1'])
  assert.deepEqual(r.p.threads.slice(2).map((t) => [t.state, t.wait]), [['queued', 'memory'], ['queued', 'memory'], ['queued', 'memory']])
  // once refused it does not ask again: a later thread cannot pass an earlier one
  assert.equal(r.calls(), 3)
})

test('the reason is the one the gate gave', () => {
  const r = rig([mk('a', 'queued')], { admit: refuseFrom(1, 'warming') })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].wait, 'warming')
})

test('a thread that waits for another is not offered to the gate and keeps no reason', () => {
  const r = rig([mk('b', 'queued'), mk('c', 'queued')], { admit: refuseFrom(1) })
  r.p.threads[0].wait = 'memory'
  r.host.blocked = (_p, t) => t.id === 'b'
  pumpThreads(r.host, r.p)
  assert.equal(r.calls(), 1)
  assert.equal(r.p.threads[0].wait, undefined)
  assert.equal(r.p.threads[1].wait, 'memory')
})

test('a thread that starts drops its reason to wait', () => {
  let open = false
  const r = rig([mk('a', 'queued')], { admit: () => (open ? { ok: true } : { ok: false, reason: 'memory' }) })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].wait, 'memory')
  open = true
  pumpThreads(r.host, r.p)
  assert.deepEqual(r.started, ['a'])
  assert.equal(r.p.threads[0].wait, undefined)
})

test('a thread that left the queue drops its reason', () => {
  const r = rig([mk('a', 'cancelled')])
  r.p.threads[0].wait = 'memory'
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].wait, undefined)
})

test('a start that throws fails that thread, is not reported as started, and the next one still starts', () => {
  const r = rig([mk('x', 'queued'), mk('y', 'queued')], { throwOn: ['x'] })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].state, 'failed')
  assert.match(r.p.threads[0].note ?? '', /boom/)
  assert.deepEqual(r.failed, ['x'])
  assert.deepEqual(r.started, ['y'])
  assert.deepEqual(r.told, ['y'])
})

test('the wake hook runs before the queue', () => {
  const r = rig([mk('a', 'running'), mk('c', 'queued')])
  const order: string[] = []
  r.host.wake = () => void order.push('wake')
  const start = r.host.start
  r.host.start = (q, t) => (order.push(t.id), start(q, t))
  pumpThreads(r.host, r.p)
  assert.deepEqual(order, ['wake', 'c'])
})

test('running threads count across projects; one that only waits on background tasks does not', () => {
  const r = rig([mk('a', 'running'), mk('b', 'running'), mk('q', 'queued')], { held: ['b'] })
  const other = proj([mk('c', 'running'), mk('d', 'done')], 'o')
  // `c` runs without a handle (between runs): it still counts
  assert.equal(runningCount(r.handles, [r.p, other]), 2)
  assert.equal(runningCount(r.handles, [r.p]), 1)
})

test('a thread waiting on background tasks keeps its state', () => {
  const r = rig([mk('a', 'running')], { held: ['a'] })
  pumpThreads(r.host, r.p)
  assert.equal(r.p.threads[0].state, 'running')
})

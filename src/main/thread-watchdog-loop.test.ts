import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkThreads, type WatchHost } from './thread-watchdog.ts'
import { applyThreadEvent } from './thread-events.ts'
import { resetProgress, runProgressOf } from './run-tools.ts'
import { CYCLE_WINDOW, EXPLORING_MS, LOOP_REPEATS, NO_PROGRESS_MS } from '../shared/thread-watch.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import type { AgentEvent } from './adapters/types.ts'

const T0 = Date.parse('2026-11-27T10:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()

function rig() {
  const t = { id: 't', title: 'Render', state: 'running', agent: 'claude', todos: [], steps: [], messages: [], runAt: iso(T0), aliveAt: iso(T0), updatedAt: iso(T0) } as unknown as Thread
  const p = { id: 'p', path: '/tmp/demo', messages: [], threads: [t] } as unknown as Project
  const host: WatchHost = { state: { projects: [p] }, msg: (author, text) => ({ id: '1', author, text, time: '' }) as Message, touch: () => {} }
  resetProgress(t, T0)
  const send = (e: AgentEvent, at: number) => applyThreadEvent(p, t, e, new Date(at))
  let n = 0
  /** one whole call: starts, then ends with `result` */
  const call = (signature: string, result: string | undefined, at: number) => {
    const id = `c${n++}`
    send({ kind: 'activity', text: signature, id, signature }, at)
    send({ kind: 'tool-end', id, result }, at + 1)
  }
  return { t, p, host, send, call }
}

test('polling a background job whose output changes is neither a loop nor lack of progress', () => {
  const r = rig()
  const step = NO_PROGRESS_MS / 7
  for (let i = 0; i < 8; i++) {
    const at = T0 + i * step
    r.call('Bash tail render.log', `frame=${i * 100}`, at)
    checkThreads(r.host, at + 2)
    assert.equal(r.t.watch, undefined, `after poll ${i + 1}`)
  }
  assert.equal(runProgressOf(r.t).repeats, 1)
})

test('polling between waits: the changing output still counts as progress', () => {
  const r = rig()
  const step = NO_PROGRESS_MS / 5
  for (let i = 0; i < 8; i++) {
    r.call('Bash sleep 60', '', T0 + i * step)
    r.call('Bash tail render.log', `frame=${i}`, T0 + i * step + 10)
  }
  checkThreads(r.host, T0 + 7 * step + 100)
  assert.equal(r.t.watch, undefined)
})

test('the same call with the same result over and over is still a loop', () => {
  const r = rig()
  for (let i = 0; i < LOOP_REPEATS; i++) r.call('Bash npm test', 'same failure', T0 + i * 10)
  checkThreads(r.host, T0 + 100)
  assert.equal(r.t.watch?.kind, 'loop')
})

test('a result that changed once starts the count again from there', () => {
  const r = rig()
  r.call('Bash x', 'a', T0)
  for (let i = 0; i < LOOP_REPEATS - 1; i++) r.call('Bash x', 'b', T0 + 10 + i * 10)
  checkThreads(r.host, T0 + 100)
  assert.equal(r.t.watch, undefined)
  r.call('Bash x', 'b', T0 + 200)
  checkThreads(r.host, T0 + 300)
  const kind = (): string | undefined => r.t.watch?.kind
  assert.equal(kind(), 'loop')
})

test('without a result the calls are counted as they start', () => {
  const r = rig()
  for (let i = 0; i < LOOP_REPEATS; i++) r.call('Read a.ts', undefined, T0 + i * 10)
  checkThreads(r.host, T0 + 100)
  assert.equal(r.t.watch?.kind, 'loop')
})

test('a late result of an earlier, different call does not reset the current one', () => {
  const r = rig()
  r.send({ kind: 'activity', text: 'slow', id: 'slow', signature: 'slow' }, T0)
  for (let i = 0; i < LOOP_REPEATS - 1; i++) r.call('Read a.ts', 'x', T0 + i * 10)
  r.send({ kind: 'tool-end', id: 'slow', result: 'z' }, T0 + 90)
  r.call('Read a.ts', 'x', T0 + 95)
  assert.equal(runProgressOf(r.t).repeats, LOOP_REPEATS)
})

/** a different file each time, 20 s apart, the agent signalling all along */
function explore(r: ReturnType<typeof rig>, from: number, to: number) {
  for (let i = from; i < to; i++) {
    const at = T0 + (i + 1) * 20_000
    r.t.aliveAt = iso(at)
    r.call(`Read f${i}.ts`, `content ${i}`, at)
  }
}

test('a long run of different reads with recent activity raises no warning', () => {
  const r = rig()
  explore(r, 0, 45)
  checkThreads(r.host, T0 + 15 * 60_000 + 9_000)
  assert.equal(r.t.watch, undefined)
  assert.equal(r.p.messages.length, 0)
})

test('much longer only reading: a neutral note, nothing in the coordinator chat', () => {
  const r = rig()
  explore(r, 0, 93)
  checkThreads(r.host, T0 + EXPLORING_MS + 60_000)
  assert.equal(r.t.watch?.kind, 'explorando')
  assert.equal(r.p.messages.length, 0)
})

const alternate = (r: ReturnType<typeof rig>, at: number) => {
  for (let i = 0; i < CYCLE_WINDOW; i++) {
    r.t.aliveAt = iso(at)
    if (i % 2) r.call('Bash npm test', 'same failure', at + i * 10)
    else r.call('Read a.ts', 'same content', at + i * 10)
  }
}

test('two calls alternating with the same results are a loop, after long without progress', () => {
  const r = rig()
  alternate(r, T0)
  checkThreads(r.host, T0 + 1_000)
  assert.equal(r.t.watch, undefined)
  r.t.aliveAt = iso(T0 + NO_PROGRESS_MS)
  checkThreads(r.host, T0 + NO_PROGRESS_MS)
  const watch = r.t.watch as Thread['watch']
  assert.equal(watch?.kind, 'loop')
  assert.ok(watch.detail.includes('(Read a.ts; Bash npm test)'))
  assert.equal(r.p.messages.length, 1)
})

test('a neutral note turning into a loop is noted in the coordinator chat, counted from then', () => {
  const r = rig()
  explore(r, 0, 93)
  const noted = T0 + EXPLORING_MS + 60_000
  checkThreads(r.host, noted)
  alternate(r, noted + 1_000)
  checkThreads(r.host, noted + 2_000)
  assert.equal(r.t.watch?.kind, 'loop')
  assert.equal(r.t.watch?.since, iso(noted + 2_000))
  assert.equal(r.p.messages.length, 1)
})

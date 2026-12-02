import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkThreads, startWatchdog, type WatchHost } from './thread-watchdog.ts'
import { applyThreadEvent } from './thread-events.ts'
import { resetProgress } from './run-tools.ts'
import { IGNORED_MS, LOOP_REPEATS, NO_PROGRESS_MS, STALL_MS } from '../shared/thread-watch.ts'
import type { Message, Project, Thread } from '../shared/types.ts'

const T0 = Date.parse('2026-11-27T10:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()

function rig() {
  const t = { id: 't', title: 'Login', state: 'running', agent: 'claude', todos: [], steps: [], messages: [], runAt: iso(T0), aliveAt: iso(T0), updatedAt: iso(T0) } as unknown as Thread
  const p = { id: 'p', path: '/tmp/demo', messages: [], threads: [t] } as unknown as Project
  let touches = 0
  let cancels = 0
  const host: WatchHost = {
    state: { projects: [p] },
    msg: (author, text) => ({ id: String(p.messages.length), author, text, time: '' }) as Message,
    touch: () => void touches++
  }
  resetProgress(t, T0)
  const act = (text: string, at: number) => applyThreadEvent(p, t, { kind: 'activity', text }, new Date(at))
  return { p, t, host, act, touches: () => touches, cancels: () => cancels }
}

test('a loop marks the thread and leaves one note in the coordinator chat per episode', () => {
  const r = rig()
  for (let i = 0; i < LOOP_REPEATS; i++) r.act('Read a.ts', T0 + i)
  checkThreads(r.host, T0 + 100)
  checkThreads(r.host, T0 + 200)
  assert.equal(r.t.watch?.kind, 'loop')
  assert.equal(r.t.watch?.since, iso(T0 + 100))
  assert.equal(r.p.messages.length, 1)
  assert.equal(r.p.messages[0].author, 'system')
  assert.ok(r.p.messages[0].text.includes('Login'))
  assert.equal(r.touches(), 1)
  assert.equal(r.t.state, 'running', 'the watcher never cancels')
})

test('another action ends the loop episode; a new one is noted again', () => {
  const r = rig()
  for (let i = 0; i < LOOP_REPEATS; i++) r.act('Read a.ts', T0)
  checkThreads(r.host, T0 + 1)
  r.act('Edit a.ts', T0 + 2)
  checkThreads(r.host, T0 + 3)
  assert.equal(r.t.watch, undefined)
  for (let i = 0; i < LOOP_REPEATS; i++) r.act('Read a.ts', T0 + 4)
  checkThreads(r.host, T0 + 5)
  assert.equal(r.p.messages.length, 2)
})

test('silence, then a stopped thread loses its warning', () => {
  const r = rig()
  checkThreads(r.host, T0 + STALL_MS)
  assert.equal(r.t.watch?.kind, 'sem-sinal')
  r.t.state = 'done'
  checkThreads(r.host, T0 + STALL_MS + 1)
  assert.equal(r.t.watch, undefined)
})

test('text and plan changes count as progress; the same plan again does not', () => {
  const r = rig()
  const todos = [{ text: 'a', status: 'in_progress' as const }]
  applyThreadEvent(r.p, r.t, { kind: 'todos', items: todos }, new Date(T0))
  const late = T0 + NO_PROGRESS_MS
  for (let i = 0; i < 12; i++) r.act(i % 2 ? 'Read a.ts' : 'Bash npm test', late)
  applyThreadEvent(r.p, r.t, { kind: 'todos', items: [...todos] }, new Date(late))
  checkThreads(r.host, late)
  assert.equal(r.t.watch?.kind, 'loop')
  applyThreadEvent(r.p, r.t, { kind: 'text' } as never, new Date(late + 1))
  checkThreads(r.host, late + 2)
  assert.equal(r.t.watch, undefined)
})

test('a message waiting in line is measured from the later of its time and the run start; held ones do not count', () => {
  const r = rig()
  const kind = (): string | undefined => r.t.watch?.kind
  r.t.queued = [{ id: 'q', text: 'erro 403', time: iso(T0 - 3_600_000), state: 'queued' }]
  checkThreads(r.host, T0 + IGNORED_MS)
  assert.equal(r.t.watch, undefined)
  checkThreads(r.host, T0 + IGNORED_MS + 1)
  assert.equal(kind(), 'mensagem-ignorada')
  r.t.queued = [{ ...r.t.queued[0], state: 'held' }]
  checkThreads(r.host, T0 + IGNORED_MS + 2)
  assert.equal(r.t.watch, undefined)
})

test('a demo project is not watched', () => {
  const r = rig()
  r.p.demo = true
  checkThreads(r.host, T0 + STALL_MS)
  assert.equal(r.t.watch, undefined)
})

test('the timer checks with the injected clock until it is stopped', async () => {
  const r = rig()
  const stop = startWatchdog(r.host, 2, () => T0 + STALL_MS)
  await new Promise((done) => setTimeout(done, 20))
  stop()
  assert.equal(r.t.watch?.kind, 'sem-sinal')
  assert.equal(r.p.messages.length, 1)
})

test('the thread manager hears of a warning, but not of a message still in line', () => {
  const r = rig()
  const heard: string[] = []
  r.host.manage = (_p, e) => void heard.push(e.kind === 'alert' ? e.thread.watch!.kind : e.kind)
  r.t.queued = [{ id: 'q', text: 'do gerente', time: iso(T0), state: 'queued' }]
  checkThreads(r.host, T0 + IGNORED_MS + 1)
  assert.equal(r.t.watch?.kind, 'mensagem-ignorada')
  assert.deepEqual(heard, [])
  const l = rig()
  l.host.manage = r.host.manage
  for (let i = 0; i < LOOP_REPEATS; i++) l.act('Read a.ts', T0 + i)
  checkThreads(l.host, T0 + 100)
  assert.deepEqual(heard, ['loop'])
})

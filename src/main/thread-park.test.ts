import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parkThread, type ParkHost } from './thread-park.ts'
import { RESUME_TEXT } from './thread-interrupt.ts'
import { runThread, type RunHost } from './thread-run.ts'
import { pumpProject, type EnginePumpHost } from './engine-pump.ts'
import { enqueueMessage } from './message-queue.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import type { AgentEvent, RunOpts } from './adapters/types.ts'
import type { RunResult } from './run.ts'

const usage = { input: 10, output: 5, cached: 0, costUsd: 0 }
const settle = () => new Promise((r) => setTimeout(r, 5))

/** one running thread on a fake agent; the gate admits every start */
function rig(over: Partial<Thread> = {}) {
  const t = {
    id: 't', title: 'Login', agent: 'claude', objective: 'arrumar o login', model: 'sonnet', effort: 'medium', state: 'queued', requestId: 'r',
    messages: [], todos: [], steps: [], usage: { input: 0, output: 0, cached: 0, measured: false }, ...over
  } as unknown as Thread
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', messages: [], threads: [t], synthesized: [] } as unknown as Project
  const runs: { opts: RunOpts; end: (r: RunResult) => void; emit: (e: AgentEvent) => void; cancelled: boolean }[] = []
  const finished: boolean[] = []
  const dropped: string[] = []
  const ended: string[] = []
  const host: RunHost & ParkHost & EnginePumpHost = {
    state: { projects: [p] },
    handles: new Map(),
    approvals: { ask: async () => 'deny', drop: (x: Thread) => void dropped.push(x.id) } as unknown as RunHost['approvals'] & EnginePumpHost['approvals'],
    pluginsFor: () => [],
    msg: (author, text, extra) => ({ id: String(Math.random()), author, text, time: '', ...extra }) as Message,
    touch: () => {},
    reporter: { cancel: () => {}, afterRun: () => {}, complete: () => false },
    finished: (_p, _t, direct) => void finished.push(direct),
    pump: () => {},
    ended: (x) => void ended.push(x.id),
    gate: { request: () => ({ ok: true }), started: () => {} },
    startThread: (project, thread, prompt, direct, files) =>
      runThread(host, project, thread, prompt, direct, files, (_t, opts, emit) => {
        let end!: (r: RunResult) => void
        const result = new Promise<RunResult>((res) => (end = res))
        const run = { opts, end, emit, cancelled: false }
        runs.push(run)
        return { handle: { done: Promise.resolve(), cancel: () => void (run.cancelled = true) }, result }
      })
  }
  host.startThread(p, t, 'PROMPT', false)
  return { p, t, host, runs, finished, dropped, ended, park: () => parkThread(host, 'p', 't') }
}

test('parking a running thread stops its run and puts it back in line, waiting for memory', async () => {
  const r = rig()
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  r.park()
  assert.equal(r.runs[0].cancelled, true)
  assert.deepEqual(r.dropped, ['t'])
  assert.deepEqual([r.t.state, r.t.parked, r.t.wait], ['queued', true, 'memory'])
  assert.equal(r.host.handles.has('t'), false)
  // the gate stops measuring it and the queues are pumped
  assert.deepEqual(r.ended, ['t'])
  // the old run closing later changes nothing but the bill: no report, no synthesis
  r.runs[0].end({ done: { kind: 'done', ok: false, text: '', error: 'cancelado' }, usage })
  await settle()
  assert.deepEqual([r.t.state, r.t.parked, r.finished.length, r.t.usage.input, r.runs.length], ['queued', true, 0, 10, 1])
})

test('parking keeps the queued messages ready for the resumed run; held ones stay held', () => {
  const r = rig()
  enqueueMessage(r.t, { text: 'esperando' })
  const held = enqueueMessage(r.t, { text: 'segurada' })
  held.state = 'held'
  r.park()
  assert.deepEqual(r.t.queued?.map((q) => [q.text, q.state]), [['esperando', 'queued'], ['segurada', 'held']])
})

test('parking a thread that is not running changes nothing', () => {
  for (const state of ['queued', 'done', 'waiting', 'cancelled'] as const) {
    const r = rig()
    r.t.state = state
    const before = JSON.stringify(r.t)
    r.park()
    assert.equal(JSON.stringify(r.t), before, state)
    assert.equal(r.runs[0].cancelled, false)
    assert.deepEqual([r.dropped, r.ended], [[], []])
  }
})

test('the pump resumes a parked thread in its session with the resume text', async () => {
  const r = rig()
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  r.park()
  r.runs[0].end({ done: { kind: 'done', ok: false, text: '', error: 'cancelado' }, usage })
  await settle()
  pumpProject(r.host, r.p)
  assert.equal(r.runs.length, 2)
  assert.deepEqual([r.runs[1].opts.prompt, r.runs[1].opts.sessionId], [RESUME_TEXT, 's1'])
  assert.deepEqual([r.t.state, r.t.parked, r.t.wait], ['running', undefined, undefined])
})

test('the resumed run takes the messages queued at the park; held ones stay held', async () => {
  const r = rig()
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  enqueueMessage(r.t, { text: 'e o cadastro também' })
  const held = enqueueMessage(r.t, { text: 'segurada' })
  held.state = 'held'
  r.park()
  r.runs[0].end({ done: { kind: 'done', ok: false, text: '', error: 'cancelado' }, usage })
  await settle()
  pumpProject(r.host, r.p)
  assert.equal(r.runs.length, 2)
  assert.ok(r.runs[1].opts.prompt.includes('e o cadastro também'))
  assert.ok(!r.runs[1].opts.prompt.includes('segurada'))
  assert.equal(r.t.messages.at(-1)?.text, 'e o cadastro também')
  assert.deepEqual(r.t.queued?.map((q) => [q.text, q.state]), [['segurada', 'held']])
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interruptAndSend, RESUME_TEXT, type InterruptHost } from './thread-interrupt.ts'
import { runThread, type RunHost } from './thread-run.ts'
import { enqueueMessage } from './message-queue.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import type { AgentEvent, RunOpts } from './adapters/types.ts'
import type { RunResult } from './run.ts'

const usage = { input: 10, output: 5, cached: 0, costUsd: 0 }
const ok: RunResult = { done: { kind: 'done', ok: true, text: 'RESUMO: ok' }, sessionId: 's1', usage }
const settle = () => new Promise((r) => setTimeout(r, 5))

function rig(over: Partial<Thread> = {}) {
  const t = {
    id: 't', title: 'Login', agent: 'claude', objective: 'arrumar o login', model: 'sonnet', effort: 'medium', state: 'queued', requestId: 'r',
    messages: [], todos: [], steps: [], usage: { input: 0, output: 0, cached: 0, measured: false }, ...over
  } as unknown as Thread
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', messages: [], threads: [t], synthesized: [] } as unknown as Project
  const runs: { opts: RunOpts; end: (r: RunResult) => void; emit: (e: AgentEvent) => void; cancelled: boolean }[] = []
  const finished: boolean[] = []
  const dropped: string[] = []
  const host: RunHost & InterruptHost = {
    state: { projects: [p] },
    handles: new Map(),
    approvals: { ask: async () => 'deny', drop: (x: Thread) => void dropped.push(x.id) } as unknown as RunHost['approvals'],
    pluginsFor: () => [],
    msg: (author, text, extra) => ({ id: String(Math.random()), author, text, time: '', ...extra }) as Message,
    touch: () => {},
    reporter: { cancel: () => {}, afterRun: () => {}, complete: () => false },
    finished: (_p, _t, direct) => void finished.push(direct),
    pump: () => {},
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
  return { p, t, host, runs, finished, dropped, interrupt: () => interruptAndSend(host, 'p', 't') }
}

test('interrupting sends what is queued in the same session, at once, without ending the thread', async () => {
  const r = rig()
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  enqueueMessage(r.t, { text: 'Error 403: access_denied' })
  r.interrupt()
  assert.equal(r.runs[0].cancelled, true)
  assert.deepEqual(r.dropped, ['t'])
  assert.deepEqual([r.runs.length, r.runs[1].opts.prompt, r.runs[1].opts.sessionId], [2, 'Error 403: access_denied', 's1'])
  assert.deepEqual([r.t.state, r.t.queued, r.t.messages.map((m) => m.text)], ['running', undefined, ['Error 403: access_denied']])
  // the old run closing later changes nothing but the bill
  r.runs[0].end({ done: { kind: 'done', ok: false, text: '', error: 'cancelado' }, usage })
  await settle()
  assert.deepEqual([r.t.state, r.finished.length, r.t.usage.input], ['running', 0, 10])
  r.runs[1].end(ok)
  await settle()
  // the request was not synthesized yet: the end still goes the way of the original run
  assert.deepEqual([r.t.state, r.finished, r.t.usage.input], ['done', [false], 20])
})

test('after the synthesis of its request, the thread reports directly', async () => {
  const r = rig()
  r.p.synthesized = ['r']
  r.interrupt()
  r.runs[1].end(ok)
  await settle()
  assert.deepEqual(r.finished, [true])
})

test('with nothing queued it resumes; held messages stay held', () => {
  const r = rig()
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  enqueueMessage(r.t, { text: 'antiga' }).state = 'held'
  r.interrupt()
  assert.equal(r.runs[1].opts.prompt, RESUME_TEXT)
  assert.deepEqual(r.t.queued?.map((q) => [q.text, q.state]), [['antiga', 'held']])
})

test('a message handed to the turn and never read goes with the interruption', () => {
  const r = rig({ plan: undefined })
  r.host.handles.get('t')!.cancel()
  r.runs.length = 0
  let read = false
  const t = r.t
  r.host.startThread = (project, thread, prompt, direct, files) =>
    runThread(r.host, project, thread, prompt, direct, files, (_t, opts, emit) => {
      r.runs.push({ opts, end: () => {}, emit, cancelled: false })
      return { handle: { done: Promise.resolve(), cancel: () => {}, push: () => () => read }, result: new Promise<RunResult>(() => {}) }
    })
  r.host.startThread(r.p, t, 'PROMPT', false)
  r.runs[0].emit({ kind: 'session', sessionId: 's1' })
  enqueueMessage(t, { text: 'pare e veja o 403' })
  r.runs[0].emit({ kind: 'tool-end', id: 'x' })
  assert.equal(t.queued, undefined)
  r.interrupt()
  assert.equal(r.runs[1].opts.prompt, 'pare e veja o 403')
  assert.equal(t.messages.filter((m) => m.text === 'pare e veja o 403').length, 1)
})

test('without a session the original objective goes along', () => {
  const r = rig()
  enqueueMessage(r.t, { text: 'veja o 403' })
  r.interrupt()
  assert.ok(r.runs[1].opts.prompt.includes('arrumar o login') && r.runs[1].opts.prompt.includes('veja o 403'))
})

test('in the planning phase it resumes the plan session, still read-only', () => {
  const r = rig({ plan: { model: 'fable', effort: 'medium' } })
  r.runs[0].emit({ kind: 'session', sessionId: 's-plan' })
  enqueueMessage(r.t, { text: 'considere o 403' })
  r.interrupt()
  assert.deepEqual([r.runs[1].opts.sessionId, r.runs[1].opts.tools, r.runs[1].opts.model], ['s-plan', 'readonly', 'fable'])
})

test('only a running thread can be interrupted', () => {
  const r = rig()
  r.t.state = 'waiting'
  r.interrupt()
  interruptAndSend(r.host, 'p', 'nope')
  assert.equal(r.runs.length, 1)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AppState, Message, Project, Thread } from '../shared/types.ts'
import { WARMUP_MS } from '../shared/memory-admit.ts'
import type { RunHandle } from './adapters/types.ts'
import type { ThreadApprovals } from './approvals.ts'
import { createThreadGate, syncMemory } from './engine-memory.ts'
import { pumpProject, type EnginePumpHost } from './engine-pump.ts'
import type { MemoryGate } from './memory-gate.ts'
import type { MemoryReading } from './memory-probe.ts'

const GB = 1024

const th = (id: string, state: Thread['state'] = 'queued') =>
  ({ id, title: id, state, agent: 'claude', objective: `obj ${id}`, messages: [], todos: [], steps: [], requestId: 'r' }) as unknown as Thread
const proj = (id: string, threads: Thread[]) => ({ id, name: id, path: '/tmp', threads, messages: [], synthesized: [] }) as unknown as Project

/** two projects sharing one gate, a fake probe and clock; starts only flip the thread to running */
function setup() {
  const clock = { now: 0, reading: { totalMB: 16 * GB, availableMB: 2 * GB, procs: [] } as MemoryReading }
  const state = { projects: [proj('A', [th('a1'), th('a2')]), proj('B', [th('b1'), th('b2')])], agents: [], plugins: [] } as AppState
  const handles = new Map<string, RunHandle>()
  const started: string[] = []
  let changes = 0
  // the engine's role, as engine.ts plays it
  const host = {
    state,
    handles,
    emit: () => (changes++, true),
    pump: (p: Project) => pumpProject(pumpHost, p),
    gate: undefined as unknown as MemoryGate
  }
  const pumpHost: EnginePumpHost = {
    state,
    handles,
    startThread: (_p, t) => {
      t.state = 'running'
      started.push(t.id)
      handles.set(t.id, { done: new Promise(() => {}), cancel() {} })
    },
    msg: (author, text) => ({ id: text, author, time: '', text }) as Message,
    touch: () => syncMemory(host, host.gate),
    approvals: {} as ThreadApprovals,
    pump: (p) => host.pump(p),
    get gate() {
      return host.gate
    }
  }
  host.gate = createThreadGate(host, { reservePct: () => 15, now: () => clock.now, probe: async () => clock.reading })
  const wait = (id: string) => state.projects.flatMap((p) => p.threads).find((t) => t.id === id)!.wait
  return { host, clock, started, wait, changes: () => changes }
}

test('two queues stopped by memory: when it frees, each project starts one, the second after the next sample', async () => {
  const s = setup()
  try {
    // little memory: both queues stop and say why
    await s.host.gate.sample()
    for (const p of s.host.state.projects) s.host.pump(p)
    assert.deepEqual(s.started, [])
    assert.deepEqual(['a1', 'a2', 'b1', 'b2'].map(s.wait), ['memory', 'memory', 'memory', 'memory'])
    assert.equal(s.host.state.memory?.level, 'tight')
    // memory frees: the sample repumps every project, and the first start warms the gate up
    s.clock.reading = { totalMB: 16 * GB, availableMB: 12 * GB, procs: [] }
    await s.host.gate.sample()
    assert.deepEqual(s.started, ['a1'])
    assert.deepEqual(['a2', 'b1', 'b2'].map(s.wait), ['warming', 'warming', 'warming'])
    // the warmup is over at the next sample: the project with nothing running goes first
    s.clock.now += WARMUP_MS
    await s.host.gate.sample()
    assert.deepEqual(s.started, ['a1', 'b1'])
    assert.equal(s.wait('b1'), undefined)
    assert.ok(s.changes() > 0)
  } finally {
    s.host.gate.setLive(false)
  }
})

test('with no thread queued or running the gate stops sampling and the view goes away', async () => {
  const s = setup()
  for (const p of s.host.state.projects) for (const t of p.threads) t.state = 'done'
  syncMemory(s.host, s.host.gate)
  assert.equal(s.host.state.memory, undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AppState, Message, Project, Thread } from '../shared/types.ts'
import { WARMUP_MS } from '../shared/memory-admit.ts'
import type { RunHandle } from './adapters/types.ts'
import type { ThreadApprovals } from './approvals.ts'
import { createThreadGate, pumpAll, syncMemory } from './engine-memory.ts'
import { pumpProject, startByUser, type EnginePumpHost } from './engine-pump.ts'
import { deliverToThread } from './thread-queue.ts'
import type { MemoryGate } from './memory-gate.ts'
import type { MemoryReading } from './memory-probe.ts'

const GB = 1024

const th = (id: string, state: Thread['state'] = 'queued') =>
  ({ id, title: id, state, agent: 'claude', objective: `obj ${id}`, messages: [], todos: [], steps: [], requestId: 'r' }) as unknown as Thread
const proj = (id: string, threads: Thread[]) => ({ id, name: id, path: '/tmp', threads, messages: [], synthesized: [] }) as unknown as Project

/** two projects sharing one gate, a fake probe and clock (reading null: unreadable); starts only flip the thread to running */
function setup(projects = [proj('A', [th('a1'), th('a2')]), proj('B', [th('b1'), th('b2')])]) {
  const clock = { now: 0, reading: { totalMB: 16 * GB, availableMB: 2 * GB, procs: [] } as MemoryReading | null }
  const state = { projects, agents: [], plugins: [] } as AppState
  const handles = new Map<string, RunHandle>()
  const started: string[] = []
  let changes = 0
  let touches = 0
  // the engine's role, as engine.ts plays it
  const host = {
    state,
    handles,
    emit: () => (changes++, true),
    pump: (p: Project, quiet?: boolean) => pumpProject(pumpHost, p, quiet),
    msg: (author: Message['author'], text: string, extra?: Partial<Message>) => ({ id: text, author, time: '', text, ...extra }) as Message,
    touch: () => (touches++, syncMemory(host, host.gate)),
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
    touch: () => (touches++, syncMemory(host, host.gate)),
    approvals: {} as ThreadApprovals,
    pump: (p) => host.pump(p),
    get gate() {
      return host.gate
    }
  }
  host.gate = createThreadGate(host, { reservePct: () => 15, now: () => clock.now, probe: async () => {
      if (!clock.reading) throw new Error('unreadable')
      return clock.reading
    } })
  const wait = (id: string) => state.projects.flatMap((p) => p.threads).find((t) => t.id === id)!.wait
  return { host, pumpHost, handles, clock, started, wait, changes: () => changes, touches: () => touches }
}

test('two queues stopped by memory: when it frees, each project starts one, the second after the next sample', async () => {
  const s = setup()
  // critical memory: not even the first thread starts
  s.clock.reading = { totalMB: 16 * GB, availableMB: GB, procs: [] }
  try {
    // both queues stop and say why
    await s.host.gate.sample()
    for (const p of s.host.state.projects) s.host.pump(p)
    assert.deepEqual(s.started, [])
    assert.deepEqual(['a1', 'a2', 'b1', 'b2'].map(s.wait), ['memory', 'memory', 'memory', 'memory'])
    assert.equal(s.host.state.memory?.level, 'critical')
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

/** project A holds the unknown-memory cap with four running threads; B has one queued */
function atCap() {
  const s = setup([proj('A', ['r1', 'r2', 'r3', 'r4'].map((id) => th(id, 'running'))), proj('B', [th('b1')])])
  for (const id of ['r1', 'r2', 'r3', 'r4']) s.handles.set(id, { done: new Promise(() => {}), cancel() {} })
  s.clock.reading = null
  return s
}

/** what Engine.ended does when a run is over */
function end(s: ReturnType<typeof setup>, id: string) {
  const t = s.host.state.projects.flatMap((p) => p.threads).find((x) => x.id === id)!
  t.state = 'done'
  s.handles.delete(id)
  s.host.gate.ended(id)
  pumpAll(s.host)
}

test('a thread ending in one project starts the queue refused in another', async () => {
  const s = atCap()
  try {
    await s.host.gate.sample()
    s.host.pump(s.host.state.projects[1])
    assert.equal(s.wait('b1'), 'unknown-cap')
    end(s, 'r1')
    assert.deepEqual(s.started, ['b1'])
    assert.equal(s.wait('b1'), undefined)
  } finally {
    s.host.gate.setLive(false)
  }
})

test('a sample repumps with the running count of now, not the one saved at the refusal', async () => {
  const s = atCap()
  try {
    await s.host.gate.sample()
    s.host.pump(s.host.state.projects[1])
    assert.equal(s.wait('b1'), 'unknown-cap')
    // a run ends without anything pumping: the next sample alone must free the queue
    const r1 = s.host.state.projects[0].threads[0]
    r1.state = 'done'
    s.handles.delete('r1')
    s.host.gate.ended('r1')
    await s.host.gate.sample()
    assert.deepEqual(s.started, ['b1'])
  } finally {
    s.host.gate.setLive(false)
  }
})

test('a user message resumes a concluded thread at once, and the gate tracks it while it warms up', async () => {
  const done = { ...th('d', 'done'), sessionId: 's' } as Thread
  const s = setup([proj('A', [done, th('q')])])
  s.clock.reading = { totalMB: 16 * GB, availableMB: 12 * GB, procs: [] }
  try {
    await s.host.gate.sample()
    const p = s.host.state.projects[0]
    deliverToThread(s.pumpHost.msg, p, done, 'continue', [], false, startByUser(s.pumpHost, p, done), true)
    assert.deepEqual(s.started, ['d'])
    assert.deepEqual(s.host.gate.view().threads.map((x) => x.threadId), ['d'])
    s.host.pump(p)
    assert.deepEqual(s.started, ['d'])
    assert.equal(s.wait('q'), 'warming')
  } finally {
    s.host.gate.setLive(false)
  }
})

/** a1 (3 GB) and b1 (1 GB) running and measured, with the memory read at `availableMB` of 16 GB */
async function measured(availableMB: number) {
  const s = setup([proj('A', [th('a1', 'running')]), proj('B', [th('b1', 'running')])])
  const procs = [{ pid: 11, ppid: 1, rssKB: 3 * GB * 1024 }, { pid: 22, ppid: 1, rssKB: GB * 1024 }]
  s.clock.reading = { totalMB: 16 * GB, availableMB, procs }
  s.host.gate.started('a1', () => 11)
  s.host.gate.started('b1', () => 22)
  await s.host.gate.sample()
  const warnings = () => s.host.state.projects.flatMap((p) => p.messages.map((m) => `${p.id}: ${m.text}`))
  return { ...s, procs, warnings }
}

test('memory turning critical: the manager points to the heaviest thread, in its project, and parks nothing', async () => {
  const s = await measured(GB)
  try {
    assert.deepEqual(s.warnings(), [
      'A: [Mensagem do gerente de threads]\nMemória crítica (6% livre). A thread “a1” usa 3,0 GB. Para aliviar, use “Interromper e retomar depois” no indicador de memória.'
    ])
    assert.deepEqual(s.host.state.projects[0].messages[0].threads, ['a1'])
    assert.deepEqual(s.host.state.projects.flatMap((p) => p.threads.map((t) => t.state)), ['running', 'running'])
  } finally {
    s.host.gate.setLive(false)
  }
})

test('one warning per critical spell: an unreadable sample does not end it, getting back to ok does', async () => {
  const s = await measured(GB)
  try {
    await s.host.gate.sample()
    const reading = s.clock.reading
    s.clock.reading = null
    await s.host.gate.sample()
    s.clock.reading = reading
    await s.host.gate.sample()
    assert.equal(s.warnings().length, 1)
    s.clock.reading = { totalMB: 16 * GB, availableMB: 8 * GB, procs: s.procs }
    await s.host.gate.sample()
    s.clock.reading = reading
    await s.host.gate.sample()
    assert.equal(s.warnings().length, 2)
  } finally {
    s.host.gate.setLive(false)
  }
})

test('with nothing running, a tight machine starts the first thread and holds the rest', async () => {
  const s = setup()
  try {
    // 2 GB free of 16 GB: under reserve + weight, above the critical line
    await s.host.gate.sample()
    for (const p of s.host.state.projects) s.host.pump(p)
    assert.deepEqual(s.started, ['a1'])
    assert.equal(s.host.state.memory?.level, 'tight')
    // once the warmup is over, the next one waits for memory
    s.clock.now += WARMUP_MS
    await s.host.gate.sample()
    pumpAll(s.host)
    assert.deepEqual(s.started, ['a1'])
    assert.deepEqual(['a2', 'b1', 'b2'].map(s.wait), ['memory', 'memory', 'memory'])
  } finally {
    s.host.gate.setLive(false)
  }
})

test('pumping every project writes the state once', () => {
  const s = setup([proj('A', []), proj('B', []), proj('C', [])])
  const before = s.touches()
  pumpAll(s.host)
  assert.equal(s.touches() - before, 1)
})

test('a warning that found no thread is tried again at the next critical sample', async () => {
  // a1 is measured by the gate before its project lists it
  const s = setup([proj('A', [])])
  s.clock.reading = { totalMB: 16 * GB, availableMB: GB, procs: [{ pid: 11, ppid: 1, rssKB: 2 * GB * 1024 }] }
  try {
    s.host.gate.started('a1', () => 11)
    await s.host.gate.sample()
    const warnings = () => s.host.state.projects[0].messages.length
    assert.equal(warnings(), 0)
    s.host.state.projects[0].threads.push(th('a1', 'running'))
    await s.host.gate.sample()
    assert.equal(warnings(), 1)
    await s.host.gate.sample()
    assert.equal(warnings(), 1)
  } finally {
    s.host.gate.setLive(false)
  }
})

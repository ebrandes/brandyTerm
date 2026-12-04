import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MemoryGate } from './memory-gate.ts'
import type { MemoryReading } from './memory-probe.ts'

const GB = 1024

/** a gate with a fake probe and clock; `reading` null makes the probe throw */
function setup() {
  const state = { now: 0, reading: null as MemoryReading | null, repumps: 0, running: 0, changes: 0, critical: [] as { threadId: string; mb: number }[] }
  const gate = new MemoryGate({
    probe: async () => {
      if (!state.reading) throw new Error('no reading')
      return state.reading
    },
    reservePct: () => 15,
    now: () => state.now,
    onChange: () => void state.changes++,
    onCritical: (h) => void state.critical.push(h),
    repumpAll: () => void state.repumps++,
    running: () => state.running
  })
  /** one agent process per pid, its rss in MB */
  const read = (availableMB: number, rss: Record<number, number> = {}, totalMB = 16 * GB): void => {
    state.reading = { totalMB, availableMB, procs: Object.entries(rss).map(([pid, mb]) => ({ pid: Number(pid), ppid: 1, rssKB: mb * 1024 })) }
  }
  return { gate, state, read }
}

test('with no reading it starts up to 4 threads and holds the 5th', async () => {
  const { gate } = setup()
  await gate.sample()
  for (const running of [0, 1, 2, 3]) assert.deepEqual(gate.request(running), { ok: true })
  assert.deepEqual(gate.request(4), { ok: false, reason: 'unknown-cap' })
  assert.equal(gate.view().level, 'unknown')
})

test('a started thread warms up and holds the next one until 30 s pass', async () => {
  const { gate, state, read } = setup()
  read(8 * GB, { 10: 300 })
  await gate.sample()
  gate.started('t1', () => 10)
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  state.now = 29_999
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  state.now = 30_000
  assert.deepEqual(gate.request(1), { ok: true })
})

test('warming also applies with no reading', async () => {
  const { gate } = setup()
  gate.started('t1', () => undefined)
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
})

test('warming ends early when the thread memory stops rising between two samples', async () => {
  const { gate, state, read } = setup()
  read(8 * GB, { 10: 300 })
  gate.started('t1', () => 10)
  state.now = 1_000
  await gate.sample() // baseline
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  read(8 * GB, { 10: 600 })
  state.now = 11_000
  await gate.sample() // still rising
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  state.now = 21_000
  await gate.sample() // stable
  assert.deepEqual(gate.request(1), { ok: true })
})

test('a thread that ends while warming frees the next one at once', () => {
  const { gate } = setup()
  gate.started('t1', () => 10)
  gate.ended('t1')
  assert.deepEqual(gate.request(0), { ok: true })
  assert.deepEqual(gate.view().threads, [])
})

test('with no pid the thread warms up by time only', async () => {
  const { gate, state, read } = setup()
  read(8 * GB)
  gate.started('t1', () => undefined)
  for (const at of [1_000, 11_000, 21_000]) {
    state.now = at
    await gate.sample()
    assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  }
  state.now = 31_000
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: true })
})

test('without room the next thread waits for memory', async () => {
  const { gate, read } = setup()
  read(3 * GB)
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: false, reason: 'memory' })
})

test('a wait is repumped once a sample finds memory freed, and not before', async () => {
  const { gate, state, read } = setup()
  state.running = 2
  read(3 * GB)
  await gate.sample()
  gate.request(2)
  read(3 * GB)
  await gate.sample()
  assert.equal(state.repumps, 0)
  read(8 * GB)
  await gate.sample()
  assert.equal(state.repumps, 1)
  await gate.sample() // nothing waits anymore
  assert.equal(state.repumps, 1)
})

test('a wait on warming is repumped when a sample ends the warmup', async () => {
  const { gate, state, read } = setup()
  read(8 * GB)
  gate.started('t1', () => undefined)
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  state.now = 30_000
  await gate.sample()
  assert.equal(state.repumps, 1)
})

test('with no reading, a wait refused at the cap is repumped once threads have ended, counted afresh', async () => {
  const { gate, state } = setup()
  state.running = 4
  assert.deepEqual(gate.request(4), { ok: false, reason: 'unknown-cap' })
  await gate.sample()
  assert.equal(state.repumps, 0)
  state.running = 2
  await gate.sample()
  assert.equal(state.repumps, 1)
})

test('admitted requests never repump', async () => {
  const { gate, state, read } = setup()
  read(8 * GB)
  await gate.sample()
  gate.request(0)
  await gate.sample()
  assert.equal(state.repumps, 0)
})

test('every critical sample names the heaviest thread; other levels name none', async () => {
  const { gate, state, read } = setup()
  gate.started('leve', () => 10)
  gate.started('pesada', () => 20)
  read(8 * GB, { 10: 300, 20: 2500 })
  await gate.sample()
  assert.deepEqual(state.critical, [])
  read(1 * GB, { 10: 300, 20: 2600 })
  await gate.sample()
  assert.deepEqual(state.critical, [{ threadId: 'pesada', mb: 2600 }])
  // still critical: named again, the listener decides whether to warn
  read(900, { 10: 300, 20: 2700 })
  await gate.sample()
  assert.deepEqual(state.critical.at(-1), { threadId: 'pesada', mb: 2700 })
  assert.equal(state.critical.length, 2)
  read(8 * GB, { 10: 300, 20: 2700 })
  await gate.sample()
  assert.equal(state.critical.length, 2)
})

test('critical with no thread to name names nobody, until a thread is there', async () => {
  const { gate, state, read } = setup()
  read(1 * GB)
  await gate.sample()
  assert.deepEqual(state.critical, [])
  assert.equal(gate.view().level, 'critical')
  gate.started('t1', () => 10)
  read(1 * GB, { 10: 500 })
  await gate.sample()
  assert.deepEqual(state.critical, [{ threadId: 't1', mb: 500 }])
})

test('with nothing running, a tight machine admits the first thread; critical memory holds it', async () => {
  const { gate, read } = setup()
  // 8 GB Mac, 1.5 GB free: below reserve + weight (3 GB), above the 8% critical line
  read(1536, {}, 8 * GB)
  await gate.sample()
  assert.equal(gate.view().level, 'tight')
  assert.deepEqual(gate.request(0), { ok: true })
  assert.deepEqual(gate.request(1), { ok: false, reason: 'memory' })
  read(512, {}, 8 * GB)
  await gate.sample()
  assert.deepEqual(gate.request(0), { ok: false, reason: 'memory' })
})

test('a wait refused for memory is repumped once nothing runs anymore', async () => {
  const { gate, state, read } = setup()
  state.running = 1
  read(1536, {}, 8 * GB)
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: false, reason: 'memory' })
  state.running = 0
  await gate.sample()
  assert.equal(state.repumps, 1)
})

test('the view lists started threads by memory, rounded, heaviest first', async () => {
  const { gate, read } = setup()
  gate.started('a', () => 10)
  gate.started('b', () => 20)
  gate.started('c', () => undefined)
  read(8 * GB + 0.4, { 10: 100.4, 20: 900.6 }, 16 * GB + 0.3)
  await gate.sample()
  assert.deepEqual(gate.view(), {
    level: 'ok',
    totalMB: 16 * GB,
    availableMB: 8 * GB,
    threads: [{ threadId: 'b', mb: 901 }, { threadId: 'a', mb: 100 }, { threadId: 'c', mb: 0 }]
  })
  gate.ended('b')
  assert.deepEqual(gate.view().threads.map((t) => t.threadId), ['a', 'c'])
})

test('a failed sample makes the reading unknown again', async () => {
  const { gate, state, read } = setup()
  read(3 * GB)
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: false, reason: 'memory' })
  state.reading = null
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: true })
  assert.equal(gate.view().level, 'unknown')
})

test('onChange fires only when the view changes', async () => {
  const { gate, state, read } = setup()
  read(8 * GB)
  await gate.sample()
  assert.equal(state.changes, 1)
  read(8 * GB + 0.2)
  await gate.sample()
  assert.equal(state.changes, 1)
  gate.started('t1', () => undefined)
  assert.equal(state.changes, 2)
  read(7 * GB)
  await gate.sample()
  assert.equal(state.changes, 3)
  gate.ended('nunca-comecou')
  assert.equal(state.changes, 3)
})

test('going live samples at once; a stale reading is not used once sampling stops', async () => {
  const { gate, read } = setup()
  read(3 * GB)
  gate.setLive(true)
  await new Promise((r) => setImmediate(r))
  assert.equal(gate.view().availableMB, 3 * GB)
  assert.deepEqual(gate.request(1), { ok: false, reason: 'memory' })
  gate.setLive(false)
  assert.deepEqual(gate.request(1), { ok: true })
})

/** a gate whose probe calls wait until the test resolves them, in any order */
function deferred() {
  const pending: ((r: MemoryReading) => void)[] = []
  const gate = new MemoryGate({
    probe: () => new Promise<MemoryReading>((resolve) => void pending.push(resolve)),
    reservePct: () => 15,
    now: () => 0,
    onChange: () => {},
    onCritical: () => {},
    repumpAll: () => {},
    running: () => 0
  })
  const reading = (availableMB: number): MemoryReading => ({ totalMB: 16 * GB, availableMB, procs: [] })
  return { gate, pending, reading }
}

test('a sample landing after sampling stopped is dropped and the reading stays stale', async () => {
  const { gate, pending, reading } = deferred()
  gate.setLive(true)
  gate.setLive(false)
  pending[0](reading(3 * GB))
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(gate.request(1), { ok: true })
  assert.equal(gate.view().level, 'unknown')
})

test('an older sample resolving after a newer one does not overwrite it', async () => {
  const { gate, pending, reading } = deferred()
  gate.setLive(true)
  gate.setLive(false)
  gate.setLive(true)
  pending[1](reading(8 * GB))
  await new Promise((r) => setImmediate(r))
  pending[0](reading(3 * GB))
  await new Promise((r) => setImmediate(r))
  gate.setLive(false)
  assert.equal(gate.view().availableMB, 8 * GB)
})

test('a pid missing from the listing keeps the last measurement and does not end the warmup', async () => {
  const { gate, state, read } = setup()
  read(8 * GB, { 10: 300 })
  gate.started('t1', () => 10)
  state.now = 1_000
  await gate.sample() // baseline 300
  read(8 * GB, {})
  state.now = 11_000
  await gate.sample()
  assert.deepEqual(gate.request(1), { ok: false, reason: 'warming' })
  assert.deepEqual(gate.view().threads, [{ threadId: 't1', mb: 300 }])
})

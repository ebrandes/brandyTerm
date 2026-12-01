import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startWatchdog, checkThreads, type WatchHost } from './thread-watchdog.ts'
import { createLifeSampler } from './thread-life-watch.ts'
import { createLifeProbe, type LifeProbe, type LifeTarget } from './life-probe.ts'
import { applyThreadEvent } from './thread-events.ts'
import { resetProgress } from './run-tools.ts'
import { LOOP_REPEATS, NO_PROGRESS_MS, STALL_MS } from '../shared/thread-watch.ts'
import { PROBE_AFTER_MS } from '../shared/thread-life.ts'
import { runHealth } from '../renderer/src/health.ts'
import type { Message, Project, Thread } from '../shared/types.ts'

const T0 = Date.parse('2026-11-27T10:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()
const AGENT = 10

function rig() {
  const t = { id: 't', title: 'Render', state: 'running', agent: 'claude', todos: [], steps: [], messages: [], runAt: iso(T0), aliveAt: iso(T0), updatedAt: iso(T0) } as unknown as Thread
  const p = { id: 'p', path: '/tmp/demo', messages: [], threads: [t] } as unknown as Project
  let touches = 0
  const handles = new Map([['t', { pid: (): number | undefined => AGENT }]])
  const host: WatchHost = { state: { projects: [p] }, handles, msg: (author, text) => ({ id: '1', author, text, time: '' }) as Message, touch: () => void touches++ }
  resetProgress(t, T0)
  /** the real probe over a made-up process table: the agent and one child, with the CPU the test says */
  let childCpu = 0
  let listings = 0
  const probe = createLifeProbe('darwin', async () => (listings++, `10 1 0:01.00\n11 10 0:${String(childCpu).padStart(2, '0')}.00\n`), () => false)
  const sampler = createLifeSampler(host, probe)
  const seen: string[] = []
  /** the watcher's ticks from `from` to `to`; `cpu(at)`: CPU seconds the child has used by then */
  const ticks = async (from: number, to: number, cpu: (at: number) => number) => {
    for (let at = from; at <= to; at += 30_000) {
      childCpu = cpu(at - T0)
      await sampler(at)
      checkThreads(host, at)
      if (t.watch) seen.push(t.watch.kind)
    }
  }
  return { t, p, host, handles, ticks, seen, sampler, listings: () => listings, touches: () => touches }
}

const busy = (at: number) => Math.floor(at / 30_000) * 2

test('a long command with a busy process is not "Sem sinal": neutral state instead', async () => {
  const r = rig()
  r.t.tool = { label: '$ ffmpeg', since: iso(T0) } as Thread['tool']
  await r.ticks(T0 + 30_000, T0 + 10 * 60_000, busy)
  assert.deepEqual(r.seen, [])
  assert.equal(r.p.messages.length, 0)
  assert.equal(runHealth(r.t, T0 + 10 * 60_000)?.state, 'ativo-quieto')
  assert.equal(r.touches(), 1, 'the life state is pushed when it changes, not on every tick')
})

test('a stopped process with no CPU and no output is still "Sem sinal"', async () => {
  const r = rig()
  await r.ticks(T0 + 30_000, T0 + STALL_MS, () => 3)
  assert.equal(r.t.watch?.kind, 'sem-sinal')
  assert.equal(runHealth(r.t, T0 + STALL_MS)?.state, 'sem-sinal')
})

test('a process that was working and froze warns once the signs fade', async () => {
  const r = rig()
  await r.ticks(T0 + 30_000, T0 + 8 * 60_000, (at) => busy(Math.min(at, 5 * 60_000)))
  assert.equal(r.t.watch?.kind, 'sem-sinal')
})

test('with no pid to look at, silence alone decides, as before', async () => {
  const r = rig()
  r.handles.clear()
  await r.ticks(T0 + 30_000, T0 + STALL_MS, busy)
  assert.equal(r.t.watch?.kind, 'sem-sinal')
  assert.equal(r.listings(), 0)
})

test('nothing is listed while no thread is quiet, repeating or without progress', async () => {
  const r = rig()
  for (let at = T0; at < T0 + 20 * 60_000; at += 30_000) {
    r.t.aliveAt = iso(at - 10_000)
    await r.sampler(at)
  }
  r.t.aliveAt = iso(T0)
  r.t.approval = { id: 'a' } as Thread['approval']
  await r.sampler(T0 + PROBE_AFTER_MS)
  r.t.approval = undefined
  r.p.demo = true
  await r.sampler(T0 + PROBE_AFTER_MS)
  assert.equal(r.listings(), 0)
})

test('the life state is dropped as soon as the thread signals again', async () => {
  const r = rig()
  await r.ticks(T0 + PROBE_AFTER_MS, T0 + PROBE_AFTER_MS + 60_000, busy)
  assert.ok(r.t.life)
  r.t.aliveAt = iso(T0 + 200_000)
  await r.sampler(T0 + 210_000)
  assert.equal(r.t.life, undefined)
})

const same = (r: ReturnType<typeof rig>, times: number, at: number) => {
  for (let i = 0; i < times; i++) {
    r.t.aliveAt = iso(at)
    applyThreadEvent(r.p, r.t, { kind: 'activity', text: 'tail', id: `i${i}`, signature: 'tail' }, new Date(at))
    applyThreadEvent(r.p, r.t, { kind: 'tool-end', id: `i${i}`, result: 'igual' }, new Date(at))
  }
}

test('same call and result while a process works: a loop only at triple the count', async () => {
  const r = rig()
  r.t.life = { active: true, work: true }
  same(r, LOOP_REPEATS * 3 - 1, T0)
  checkThreads(r.host, T0 + 1)
  assert.equal(r.t.watch, undefined)
  resetProgress(r.t, T0)
  same(r, LOOP_REPEATS * 3, T0)
  checkThreads(r.host, T0 + 2)
  assert.equal((r.t.watch as Thread['watch'])?.kind, 'loop')
})

test('the agent being busy by itself does not hide a loop', () => {
  const r = rig()
  r.t.life = { active: true, work: false }
  same(r, LOOP_REPEATS, T0)
  checkThreads(r.host, T0 + 1)
  assert.equal(r.t.watch?.kind, 'loop')
})

test('waiting on a working process is not lack of progress', () => {
  const r = rig()
  r.t.life = { active: true, work: true }
  const late = T0 + NO_PROGRESS_MS
  for (let i = 0; i < 8; i++) applyThreadEvent(r.p, r.t, { kind: 'activity', text: `Read ${i}` }, new Date(late))
  r.t.aliveAt = iso(late)
  checkThreads(r.host, late)
  assert.equal(r.t.watch, undefined)
  r.t.life = { active: false, work: false }
  checkThreads(r.host, late + 1)
  assert.equal((r.t.watch as Thread['watch'])?.kind, 'sem-progresso')
})

test('a probe that takes long is never run twice at once, and a late answer for an ended run is dropped', async () => {
  const r = rig()
  let calls = 0
  let answer = (_: Map<string, { active: boolean; work: boolean }>) => {}
  const slow: LifeProbe = (_targets: LifeTarget[]) => (calls++, new Promise((done) => (answer = done)))
  const sampler = createLifeSampler(r.host, slow)
  const first = sampler(T0 + PROBE_AFTER_MS)
  await sampler(T0 + PROBE_AFTER_MS + 30_000)
  assert.equal(calls, 1)
  r.handles.set('t', { pid: () => 77 })
  answer(new Map([['p/t', { active: true, work: true }]]))
  await first
  assert.equal(r.t.life, undefined)
})

test('the timer samples before it judges', async () => {
  const r = rig()
  let probed = 0
  const stop = startWatchdog(r.host, 2, () => T0 + STALL_MS, async (targets) => (probed++, new Map(targets.map((x) => [x.key, { active: true, work: true }]))))
  await new Promise((done) => setTimeout(done, 20))
  stop()
  assert.ok(probed > 0)
  assert.equal(r.t.watch, undefined)
})

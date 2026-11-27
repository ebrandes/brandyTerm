import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { applyThreadEvent } from './thread-events.ts'
import type { Project, Thread } from '../shared/types.ts'

const T0 = Date.parse('2026-11-27T04:00:00.000Z')
const project = { path: '/p' } as Project
const thread = () => ({ state: 'running', todos: [], steps: [] }) as unknown as Thread

/** a run under a fake clock: `at(seconds)` moves it, `send` applies an event and tells whether the UI refreshes */
function clock() {
  mock.timers.enable({ apis: ['Date'], now: T0 })
  const t = thread()
  return {
    t,
    at: (secs: number) => mock.timers.setTime(T0 + secs * 1000),
    send: (e: Parameters<typeof applyThreadEvent>[2]) => applyThreadEvent(project, t, e),
    iso: (secs: number) => new Date(T0 + secs * 1000).toISOString()
  }
}
test.afterEach(() => mock.timers.reset())

test('a long command with a heartbeat every 30s keeps refreshing the UI', () => {
  const c = clock()
  c.send({ kind: 'activity', id: 'a', text: '$ ffmpeg -i /p/in.mp4 out.mp4' })
  const pushes: number[] = []
  for (let s = 30; s <= 600; s += 30) {
    c.at(s)
    if (c.send({ kind: 'alive' })) pushes.push(s)
  }
  const gaps = pushes.map((s, i) => s - (pushes[i - 1] ?? 0))
  assert.ok(pushes.length > 0, 'the renderer never hears about the running command')
  assert.ok(Math.max(...gaps, 600 - pushes.at(-1)!) <= 60, `pushes at ${pushes}`)
})

test('signals in quick succession do not flood the UI', () => {
  const c = clock()
  let pushes = 0
  for (let ms = 0; ms < 60_000; ms += 100) {
    c.at(ms / 1000)
    if (c.send({ kind: 'alive' })) pushes++
  }
  assert.ok(pushes <= 3, `${pushes} pushes in a minute`)
})

test('the running tool shows with its start time and leaves when it ends', () => {
  const c = clock()
  assert.equal(c.send({ kind: 'activity', id: 'a', text: '$ ls /p/out' }), true)
  assert.deepEqual(c.t.tool, { id: 'a', label: '$ ls ./out', since: c.iso(0) })
  c.at(5)
  assert.equal(c.send({ kind: 'tool-end', id: 'a' }), true)
  assert.equal(c.t.tool, undefined)
  assert.equal(c.t.activityAt, c.iso(5))
})

test('with two tools in parallel the one still open stays on screen', () => {
  const c = clock()
  c.send({ kind: 'activity', id: 'a', text: 'Agente Explore: busca' })
  c.at(2)
  c.send({ kind: 'activity', id: 'b', text: '↳ Explore · Bash ls' })
  assert.equal(c.t.tool?.id, 'b')
  c.send({ kind: 'tool-end', id: 'b' })
  assert.equal(c.t.tool?.id, 'a')
  assert.equal(c.t.tool?.since, c.iso(0))
})

test('progress of a tool never announced opens it with its real start, without adding a step', () => {
  const c = clock()
  c.at(100)
  assert.equal(c.send({ kind: 'progress', id: 'x', label: 'Bash', elapsed: 90 }), true)
  assert.deepEqual(c.t.tool, { id: 'x', label: 'Bash', since: c.iso(10) })
  assert.deepEqual(c.t.steps, [])
})

test('a hidden Code Mode script shows as the running tool until it is reported done', () => {
  const c = clock()
  assert.equal(c.send({ kind: 'progress', id: 's1', label: 'script do Code Mode' }), true)
  c.at(300)
  c.send({ kind: 'activity', id: 'in', text: '$ sleep 1' })
  c.send({ kind: 'tool-end', id: 'in' })
  assert.deepEqual(c.t.tool, { id: 's1', label: 'script do Code Mode', since: c.iso(0) })
  assert.equal(c.send({ kind: 'progress', id: 's1', done: true }), true)
  assert.equal(c.t.tool, undefined)
})

test('the end of the run leaves no tool on screen', () => {
  const c = clock()
  c.send({ kind: 'activity', id: 'a', text: '$ render' })
  c.send({ kind: 'done', ok: true, text: '' })
  assert.equal(c.t.tool, undefined)
})

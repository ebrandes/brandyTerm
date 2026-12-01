import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatElapsed, runHealth, silenceText } from './health.ts'
import type { Thread } from '../../shared/types.ts'

const NOW = Date.parse('2026-11-27T04:00:00.000Z')
const ago = (secs: number) => new Date(NOW - secs * 1000).toISOString()
const thread = (alive: number, tool?: number) =>
  ({ state: 'running', aliveAt: ago(alive), updatedAt: ago(3600), tool: tool === undefined ? undefined : { label: '$ render', since: ago(tool) } }) as unknown as Thread

test('recent signals and nothing long running: active', () => {
  assert.deepEqual(runHealth(thread(5), NOW), { state: 'ativo', toolSecs: undefined, silentSecs: 5 })
  assert.equal(runHealth(thread(5, 20), NOW)?.state, 'ativo')
})

test('a command running for 15 minutes with heartbeats is long, not stalled', () => {
  assert.deepEqual(runHealth(thread(25, 906), NOW), { state: 'longo', toolSecs: 906, silentSecs: 25 })
})

test('silence is said as such; with a call open it is not called stopped', () => {
  const bare = runHealth(thread(300), NOW)!
  assert.equal(bare.state, 'sem-sinal')
  assert.equal(silenceText(bare), 'Sem sinal do agente há 5 min — pode estar parada.')
  const open = runHealth(thread(300, 600), NOW)!
  assert.equal(open.state, 'sem-sinal')
  assert.equal(silenceText(open), 'Comando em curso há 10 min, sem sinal do agente há 5 min.')
  assert.doesNotMatch(silenceText(open), /parada/)
})

test('a clock behind the events counts as zero, and a stopped or waiting thread has no health', () => {
  assert.deepEqual(runHealth(thread(-10, -10), NOW), { state: 'ativo', toolSecs: 0, silentSecs: 0 })
  assert.equal(runHealth({ ...thread(5), state: 'done' }, NOW), undefined)
  assert.equal(runHealth({ ...thread(500), approval: { id: 'a' } as Thread['approval'] }, NOW), undefined)
})

test('elapsed time reads as seconds, minutes or hours', () => {
  assert.deepEqual([45, 134, 3905].map(formatElapsed), ['45 s', '2 min 14 s', '1 h 05 min'])
})

test('silent but with a live process: a neutral state, not a stall', () => {
  const live = { ...thread(600, 900), life: { active: true, work: true } }
  assert.deepEqual(runHealth(live, NOW), { state: 'ativo-quieto', toolSecs: 900, silentSecs: 600 })
  assert.equal(runHealth({ ...live, life: { active: false, work: false } }, NOW)?.state, 'sem-sinal')
  assert.equal(runHealth({ ...thread(25, 906), life: { active: true, work: true } }, NOW)?.state, 'longo')
})

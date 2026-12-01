import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_CPU_ACTIVE_MS, CPU_ACTIVE_MS, LIFE_FRESH_MS, SAMPLE_MAX_AGE_MS, cpuSigns, judgeLife, type LifeSample, type LifeTrack, type ThreadLife } from './thread-life.ts'

const AGENT = 10
const sample = (at: number, cpu: Record<number, number>): LifeSample => ({ at, root: AGENT, cpu: new Map(Object.entries(cpu).map(([k, v]) => [Number(k), v])) })

/** feeds samples every 30 s; returns the last judgement */
function run(cpus: Record<number, number>[], wrote = false) {
  let track: LifeTrack | undefined
  let life: ThreadLife | undefined
  cpus.forEach((cpu, i) => ({ track, life } = judgeLife(track, sample(i * 30_000, cpu), wrote)))
  return life
}

test('the first sample judges nothing', () => {
  assert.equal(run([{ [AGENT]: 90_000, 11: 90_000 }]), undefined)
})

test('a child burning CPU is work', () => {
  assert.deepEqual(run([{ [AGENT]: 1000, 11: 5000 }, { [AGENT]: 1000, 11: 5000 + CPU_ACTIVE_MS }]), { active: true, work: true })
})

test('an idle agent with an idle child shows no sign', () => {
  assert.deepEqual(run([{ [AGENT]: 1000, 11: 5000 }, { [AGENT]: 1370, 11: 5000 }]), { active: false, work: false })
})

test('the agent alone working hard is activity, not work outside it', () => {
  assert.deepEqual(run([{ [AGENT]: 1000 }, { [AGENT]: 1000 + AGENT_CPU_ACTIVE_MS }]), { active: true, work: false })
})

test('a short-lived child that exited does not cancel what another one did', () => {
  const s = cpuSigns(sample(0, { [AGENT]: 0, 11: 60_000, 12: 100 }), sample(30_000, { [AGENT]: 0, 12: 100 + CPU_ACTIVE_MS }))
  assert.equal(s.work, true)
})

test('children born since the last sample count what they already used', () => {
  assert.equal(cpuSigns(sample(0, { [AGENT]: 0 }), sample(30_000, { [AGENT]: 0, 13: CPU_ACTIVE_MS })).work, true)
})

test('the bar grows with a longer gap between samples', () => {
  assert.equal(cpuSigns(sample(0, { 11: 0 }), sample(60_000, { 11: CPU_ACTIVE_MS })).work, false)
})

test('files written count as work even with no CPU', () => {
  assert.deepEqual(run([{ [AGENT]: 0 }, { [AGENT]: 0 }], true), { active: true, work: true })
})

test('a sign holds for a while and then fades', () => {
  const busy = { [AGENT]: 0, 11: 2000 }
  const quiet = [{ [AGENT]: 0, 11: 0 }, busy, busy, busy]
  assert.equal(run(quiet)?.active, true)
  assert.ok(2 * 30_000 <= LIFE_FRESH_MS && 3 * 30_000 > LIFE_FRESH_MS)
  assert.equal(run([...quiet, busy])?.active, false)
})

test('an old sample is thrown away instead of reading as activity', () => {
  const first = judgeLife(undefined, sample(0, { 11: 0 }), false).track
  assert.equal(judgeLife(first, sample(SAMPLE_MAX_AGE_MS + 1, { 11: 999_000 }), false).life, undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { admit, clampReservePct, DEFAULT_RESERVE_PCT, levelOf } from './memory-admit.ts'

const GB = 1024

test('with room past the reserve and the weight of one thread, the next one starts', () => {
  assert.deepEqual(admit({ totalMB: 16 * GB, availableMB: 8 * GB, reservePct: 15, warming: false, running: 1 }), { ok: true })
})

test('without room it waits for memory', () => {
  assert.deepEqual(admit({ totalMB: 16 * GB, availableMB: 3 * GB, reservePct: 15, warming: false, running: 1 }), { ok: false, reason: 'memory' })
})

test('a thread still warming up holds the next one, whatever the memory', () => {
  assert.deepEqual(admit({ totalMB: 16 * GB, availableMB: 8 * GB, reservePct: 15, warming: true, running: 1 }), { ok: false, reason: 'warming' })
})

test('the 2 GB minimum reserve applies on an 8 GB machine, where 15% would be 1229 MB', () => {
  // 3000 - 1024 = 1976: enough for 15% (1229), not for the 2048 floor
  assert.deepEqual(admit({ totalMB: 8 * GB, availableMB: 3000, reservePct: 15, warming: false, running: 1 }), { ok: false, reason: 'memory' })
  assert.deepEqual(admit({ totalMB: 8 * GB, availableMB: 3072, reservePct: 15, warming: false, running: 1 }), { ok: true })
})

test('a larger reserve percentage holds threads sooner', () => {
  assert.deepEqual(admit({ totalMB: 16 * GB, availableMB: 6 * GB, reservePct: 40, warming: false, running: 1 }), { ok: false, reason: 'memory' })
})

test('levels: below 8% available is critical, below the reserve is tight, otherwise ok', () => {
  assert.equal(levelOf(16 * GB, 8 * GB, 15), 'ok')
  assert.equal(levelOf(16 * GB, 2 * GB, 15), 'tight')
  assert.equal(levelOf(16 * GB, 1 * GB, 15), 'critical')
  assert.equal(levelOf(8 * GB, 512, 15), 'critical')
  // 1 GB of 8 GB is 12.5%: under the 2 GB reserve, above the critical line
  assert.equal(levelOf(8 * GB, 1 * GB, 15), 'tight')
})

test('the reserve setting stays between 5 and 50, 15 when unset or not a number', () => {
  assert.equal(DEFAULT_RESERVE_PCT, 15)
  assert.deepEqual([clampReservePct(1), clampReservePct(80), clampReservePct(22.6), clampReservePct(undefined), clampReservePct(Number.NaN)], [5, 50, 23, 15, 15])
})

test('with nothing running, the first thread starts below reserve + weight unless memory is critical', () => {
  // an 8 GB Mac with 1.5 GB free: tight, short of the 3 GB the rule asks for
  const tight = { totalMB: 8 * GB, availableMB: 1536, reservePct: 15, warming: false }
  assert.deepEqual(admit({ ...tight, running: 0 }), { ok: true })
  assert.deepEqual(admit({ ...tight, running: 1 }), { ok: false, reason: 'memory' })
  // 512 MB of 8 GB is under 8%: critical holds even the first one
  assert.deepEqual(admit({ ...tight, availableMB: 512, running: 0 }), { ok: false, reason: 'memory' })
  assert.deepEqual(admit({ ...tight, warming: true, running: 0 }), { ok: false, reason: 'warming' })
})

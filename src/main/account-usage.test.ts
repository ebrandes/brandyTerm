import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseUsage } from './account-usage.ts'
import { liveWindow } from '../shared/account-usage.ts'

const NOW = Date.parse('2026-12-01T14:48:00Z') / 1000
const at = (iso: string) => Math.round(Date.parse(iso) / 1000)
const reply = (rate_limits: object | null, rate_limits_available = true) => ({ rate_limits_available, rate_limits })

test('a window past its reset is empty again, not the last number read', () => {
  assert.deepEqual(liveWindow({ utilization: 0.41, resetsAt: NOW - 1 }, NOW), { utilization: 0, renewed: true })
  assert.deepEqual(liveWindow({ utilization: 0.41, resetsAt: NOW + 60 }, NOW), { utilization: 0.41, resetsAt: NOW + 60 })
  assert.deepEqual(liveWindow({ utilization: 0.2 }, NOW), { utilization: 0.2 })
  assert.equal(liveWindow(undefined, NOW), undefined)
})

test('the usage reply becomes fractions and epoch seconds; a null window has nothing used', () => {
  const got = parseUsage(reply({ five_hour: null, seven_day: { utilization: 3, resets_at: '2026-12-08T13:00:00.520682+00:00' } }), NOW)
  assert.deepEqual(got, {
    fiveHour: { utilization: 0 },
    sevenDay: { utilization: 0.03, resetsAt: at('2026-12-08T13:00:01Z') },
    limitedUntil: undefined
  })
})

test('a full window limits the account until the latest full one resets', () => {
  const got = parseUsage(reply({
    five_hour: { utilization: 100, resets_at: '2026-12-01T18:00:00Z' },
    seven_day: { utilization: 100, resets_at: '2026-12-08T13:00:00Z' }
  }), NOW)
  assert.equal(got?.limitedUntil, at('2026-12-08T13:00:00Z'))
})

test('no plan limits (API key, token without profile access, odd reply) gives nothing', () => {
  assert.equal(parseUsage(reply(null, false), NOW), null)
  assert.equal(parseUsage(reply(null), NOW), null)
  assert.equal(parseUsage(undefined, NOW), null)
  // a window without a number stays unknown instead of becoming 0%
  assert.equal(parseUsage(reply({ five_hour: { utilization: null, resets_at: null }, seven_day: null }), NOW)?.fiveHour, undefined)
})

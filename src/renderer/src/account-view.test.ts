import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountTip, accountView, when } from './account-view.ts'
import type { ClaudeAccount } from '../../shared/account-types.ts'

// local times, so the expectations hold in any time zone (2026-12-01 is a Tuesday)
const NOW = new Date(2026, 11, 1, 11, 48).getTime()
const sec = (d: number, h: number, m = 0, s = 0) => new Date(2026, 11, d, h, m, s).getTime() / 1000
const acct = (over: Partial<ClaudeAccount> = {}): ClaudeAccount => ({
  id: 'a', label: 'Principal', kind: 'login', checkedAt: new Date(NOW).toISOString(), ...over
})

test('a reset today shows the time; another day shows the date, so next Tuesday is not read as today', () => {
  assert.equal(when(sec(1, 14, 30), NOW), '14:30')
  assert.equal(when(sec(8, 10), NOW), 'ter 08/12 10:00')
  assert.equal(when(sec(8, 9, 59, 59.6), NOW), 'ter 08/12 10:00')
})

test('each window gets its own visible line with its reset', () => {
  const v = accountView(acct({ fiveHour: { utilization: 0.12, resetsAt: sec(1, 14, 30) }, sevenDay: { utilization: 0.03, resetsAt: sec(8, 10) } }), [], NOW)
  assert.deepEqual(v.lines, ['5h 12% · renova 14:30', 'sem 3% · renova ter 08/12 10:00'])
  assert.equal(v.week, 3)
})

test('an expired window reads as renewed and an unread one is not shown as 0%', () => {
  assert.equal(accountView(acct({ fiveHour: { utilization: 0.01, resetsAt: sec(1, 8) }, sevenDay: { utilization: 0.5 } }), [], NOW).lines[0], '5h 0% · renovada')
  assert.deepEqual(accountView(acct({ sevenDay: { utilization: 0.03 } }), [], NOW).lines, ['5h sem dado', 'sem 3%'])
  assert.deepEqual(accountView(acct(), [], NOW).lines, ['limites ainda não lidos'])
  assert.deepEqual(accountView(acct({ checking: true }), [], NOW).lines, ['lendo limites…'])
})

test('at the limit it says when it is released, or only when it tries again if that is a guess', () => {
  const full = acct({ sevenDay: { utilization: 1, resetsAt: sec(8, 10) }, limitedUntil: sec(8, 10) })
  assert.deepEqual(accountView(full, [], NOW).lines, ['no limite · libera ter 08/12 10:00'])
  const guess = acct({ sevenDay: { utilization: 0.4, resetsAt: sec(8, 10) }, limitedUntil: sec(1, 12, 48) })
  assert.deepEqual(accountView(guess, [], NOW).lines, ['no limite · tenta de novo 12:48'])
  assert.equal(accountView(guess, [], NOW).limited, true)
})

test('old readings say their age', () => {
  const read = (ms: number) => accountView(acct({ checkedAt: new Date(NOW - ms).toISOString(), sevenDay: { utilization: 0.1 } }), [], NOW).age
  assert.equal(read(5 * 60_000), undefined)
  assert.equal(read(40 * 60_000), 'lido há 40 min')
  assert.equal(read(3 * 3600_000), 'lido há 3 h')
  assert.equal(read(50 * 3600_000), 'lido há 2 dias')
})

test('two entries with the same weekly use and reset are pointed out', () => {
  const week = { utilization: 0.03, resetsAt: sec(8, 10) }
  const first = acct({ sevenDay: week })
  const second = acct({ id: 'b', label: 'Lely', kind: 'token', sevenDay: week })
  assert.equal(accountView(second, [first, second], NOW).twin, 'Principal')
  assert.equal(accountView(second, [acct({ sevenDay: { utilization: 0.2, resetsAt: sec(8, 10) } }), second], NOW).twin, undefined)
  // nothing used yet is the same everywhere and proves nothing
  const idle = { utilization: 0, resetsAt: sec(8, 10) }
  assert.equal(accountView(acct({ id: 'b', sevenDay: idle }), [acct({ sevenDay: idle })], NOW).twin, undefined)
})

test('the tooltip carries everything the old card showed, and when it was read', () => {
  const week = { utilization: 0.77, resetsAt: sec(5, 17) }
  const a = acct({ plan: 'max 5x', sevenDay: week, checkedAt: new Date(NOW - 3600_000).toISOString() })
  const tip = accountTip(a, [a, acct({ id: 'b', label: 'Lely', sevenDay: week })], NOW)
  assert.equal(tip.plan, 'max 5x')
  assert.deepEqual(tip.rows, ['5h sem dado', 'sem 77% · renova sáb 05/12 17:00'])
  assert.deepEqual(tip.notes, ['lido há 1 h (01/12 10:48)', 'mesmos limites de Lely'])
})

test('a fresh reading still says when it was read; an account never read has no time', () => {
  assert.deepEqual(accountTip(acct({ sevenDay: { utilization: 0.1 } }), [], NOW).notes, ['lido em 01/12 11:48'])
  assert.deepEqual(accountTip(acct({ checkedAt: undefined }), [], NOW).notes, [])
})

test('the row flags an error or the limit, which the ring alone would not say', () => {
  assert.equal(accountView(acct({ error: 'Token inválido ou expirado' }), [], NOW).flag, 'erro')
  assert.equal(accountView(acct({ limitedUntil: sec(1, 12, 48) }), [], NOW).flag, 'limite')
  assert.equal(accountView(acct(), [], NOW).flag, undefined)
})

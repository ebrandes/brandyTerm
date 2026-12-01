import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Thread } from '../shared/types.ts'
import { clearUses, endUse, hubUse, startUse } from './thread-usage.ts'

const thread = (o: Partial<Thread> = {}) => ({ id: 't1', steps: [], ...o }) as unknown as Thread
const ads = { kind: 'mcp', name: 'Google Ads' } as const

test('an MCP use is live only while its call is open, and stays in the history', () => {
  const t = thread()
  assert.equal(startUse(t, ads, 'a'), true)
  assert.deepEqual(t.using, [ads])
  assert.equal(endUse(t, 'a'), true)
  assert.equal(t.using, undefined)
  assert.deepEqual(t.used, [{ ...ads, count: 1 }])
  assert.equal(endUse(t, 'a'), false)
})

test('a skill and its plugin stay live until the run ends: the instructions stay in effect', () => {
  const t = thread()
  startUse(t, { kind: 'skill', name: 'tdd' }, 'a')
  startUse(t, { kind: 'plugin', name: 'superpowers' }, 'a')
  endUse(t, 'a')
  assert.equal(t.using?.length, 2)
  clearUses(t)
  assert.equal(t.using, undefined)
  assert.equal(t.used?.length, 2)
})

test('the same call reported twice counts once; two calls count twice', () => {
  const t = thread()
  startUse(t, ads, 'a')
  startUse(t, ads, 'a')
  startUse(t, ads, 'b')
  assert.equal(t.used?.[0].count, 2)
})

test('a connector call seen by the stream and by the hub is one count, with the name the hub knows', () => {
  const t = thread()
  startUse(t, { kind: 'mcp', name: 'google ads' }, 'toolu_1', true)
  assert.equal(t.used, undefined)
  const done = hubUse(t, 'Google Ads')
  assert.deepEqual(t.using, [ads])
  assert.deepEqual(t.used, [{ ...ads, count: 1 }])
  done()
  endUse(t, 'toolu_1')
  assert.equal(t.using, undefined)
  assert.deepEqual(t.used, [{ ...ads, count: 1 }])
})

test('parallel hub calls keep the badge until the last one ends', () => {
  const t = thread()
  const a = hubUse(t, 'Google Ads')
  const b = hubUse(t, 'Google Ads')
  a()
  assert.deepEqual(t.using, [ads])
  b()
  assert.equal(t.using, undefined)
  assert.equal(t.used?.[0].count, 2)
})

test('a run that ends drops what a lost tool-end left open, and a late hub end is harmless', () => {
  const t = thread()
  const done = hubUse(t, 'Google Ads')
  clearUses(t)
  done()
  assert.equal(t.using, undefined)
})

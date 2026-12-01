import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stepsView } from './steps-view.ts'

const list = (n: number) => Array.from({ length: n }, (_, i) => `Read ${i}`)

test('up to the cap the label is the count and every action is listed', () => {
  assert.deepEqual(stepsView(list(1), 1), { label: '1 ação', items: list(1) })
  assert.deepEqual(stepsView(list(60), 60), { label: '60 ações', items: list(60) })
})

test('above the cap the label says how many of how many are listed', () => {
  const v = stepsView(list(60), 143)
  assert.equal(v.label, 'últimas 60 de 143 ações')
  assert.equal(v.items.length, 60)
})

test('a thread saved without a count, or with a stale one, still lists its actions', () => {
  assert.deepEqual(stepsView(list(3)), { label: '3 ações', items: list(3) })
  assert.deepEqual(stepsView(list(3), 0), { label: '3 ações', items: list(3) })
})

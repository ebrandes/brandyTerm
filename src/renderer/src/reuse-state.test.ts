import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reuse } from './reuse-state.ts'

const state = () => ({
  projects: [
    { id: 'a', busy: false, threads: [{ id: 't1', state: 'running', steps: ['x'] }, { id: 't2', state: 'done', steps: [] as string[] }] },
    { id: 'b', busy: false, threads: [] }
  ]
})

test('an equal copy gives back the old state itself', () => {
  const prev = state()
  assert.equal(reuse(prev, state()), prev)
})

test('only the path to a change gets new objects', () => {
  const prev = state()
  const next = state()
  next.projects[0].threads[0].steps.push('y')
  const out = reuse(prev, next)
  assert.deepEqual(out, next)
  assert.notEqual(out, prev)
  assert.notEqual(out.projects[0].threads[0], prev.projects[0].threads[0])
  assert.equal(out.projects[0].threads[1], prev.projects[0].threads[1])
  assert.equal(out.projects[1], prev.projects[1])
})

test('items keep their reference when one before them goes or comes', () => {
  const prev = state().projects[0].threads
  const removed = reuse(prev, [state().projects[0].threads[1]])
  assert.equal(removed.length, 1)
  assert.equal(removed[0], prev[1])
  const added = reuse(prev, [{ id: 't0', state: 'queued', steps: [] }, ...state().projects[0].threads])
  assert.deepEqual(added.map((t) => t.id), ['t0', 't1', 't2'])
  assert.equal(added[1], prev[0])
  assert.equal(added[2], prev[1])
})

test('reordering makes a new array in the new order', () => {
  const prev = state().projects[0].threads
  const out = reuse(prev, [...state().projects[0].threads].reverse())
  assert.notEqual(out, prev)
  assert.deepEqual(out.map((t) => t.id), ['t2', 't1'])
})

test('shorter and longer arrays are never the old one', () => {
  const prev = [1, 2]
  assert.deepEqual(reuse(prev, [1]), [1])
  assert.deepEqual(reuse(prev, [1, 2, 3]), [1, 2, 3])
})

test('a key set to undefined differs from a missing key', () => {
  const prev: { a: number; b?: number } = { a: 1 }
  const withKey = reuse(prev, { a: 1, b: undefined })
  assert.notEqual(withKey, prev)
  assert.ok('b' in withKey)
  assert.ok(!('b' in reuse(withKey, { a: 1 })))
  assert.notEqual(reuse({ a: 1, b: undefined }, { a: 1, c: undefined }), prev)
})

test('type changes take the new value', () => {
  assert.deepEqual(reuse({ a: [1] }, { a: { 0: 1 } }), { a: { 0: 1 } })
  assert.deepEqual(reuse({ a: null }, { a: {} }), { a: {} })
  assert.equal(reuse(null, null), null)
  assert.deepEqual(reuse(null, { a: 1 }), { a: 1 })
})

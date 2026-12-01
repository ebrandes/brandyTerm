import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trackReopens } from './plan-loop.ts'
import type { Todo } from '../shared/types.ts'

const done = (text: string, extra: Partial<Todo> = {}): Todo => ({ text, status: 'completed', ...extra })
const doing = (text: string, extra: Partial<Todo> = {}): Todo => ({ text, status: 'in_progress', ...extra })
const todo = (text: string): Todo => ({ text, status: 'pending' })

const before = [done('animar a cena'), doing('revisar')]

test('a completed step that is reopened keeps how many times, and where the work came back from', () => {
  const after = trackReopens(before, [doing('animar a cena', { why: 'o som atrasou' }), doing('revisar')], true)
  assert.deepEqual(after, [{ text: 'animar a cena', status: 'in_progress', again: 1, from: 'revisar', why: 'o som atrasou' }, doing('revisar')])
})

test('each new reopening counts, and a step done again keeps the count and drops the rest', () => {
  const once = trackReopens(before, [doing('animar a cena', { why: 'x' }), todo('revisar')], true)
  const closed = trackReopens(once, [done('animar a cena'), doing('revisar')], true)
  assert.deepEqual(closed[0], done('animar a cena', { again: 1 }))
  const twice = trackReopens(closed, [doing('animar a cena'), doing('revisar')], true)
  assert.deepEqual(twice[0], doing('animar a cena', { again: 2, from: 'revisar' }))
})

test('later lists keep the note while the step stays open', () => {
  const once = trackReopens(before, [doing('animar a cena', { why: 'x' }), todo('revisar')], true)
  const next = trackReopens(once, [doing('animar a cena'), todo('revisar')], true)
  assert.deepEqual(next, once)
  assert.equal(JSON.stringify(next), JSON.stringify(once), 'same key order: an unchanged list is not progress')
})

test('a completed step sent back to pending is a reopening too', () => {
  assert.equal(trackReopens(before, [todo('animar a cena'), doing('revisar')], true)[0].again, 1)
})

test('with stable positions, a step renamed while reopening is still the same one', () => {
  assert.equal(trackReopens(before, [doing('animar de novo'), todo('revisar')], true)[0].again, 1)
})

test('whole lists match by text: a new list of the same size is not a way back', () => {
  const next = [doing('outra coisa'), todo('mais uma')]
  assert.deepEqual(trackReopens([done('a'), done('b')], next, false), next)
})

test('whole lists find a step that moved, even when the lap in its name changed', () => {
  const prev = [done('revisar (volta 1/5)'), doing('publicar')]
  const [, review] = trackReopens(prev, [todo('publicar'), doing('revisar (volta 2/5)')], false)
  assert.deepEqual(review, doing('revisar (volta 2/5)', { again: 1, from: 'publicar' }))
})

test('whole lists match a step shown under another wording while in progress by its key', () => {
  const prev = [done('Animar a cena'), doing('Revisando', { key: 'Revisar' })]
  const [step] = trackReopens(prev, [doing('Animando a cena', { key: 'Animar a cena' }), todo('Revisar')], false)
  assert.equal(step.again, 1)
})

test('without an earlier list nothing is noted, and copies of old notes in the new one are ignored', () => {
  const stale = doing('a', { again: 3, from: 'b' })
  assert.deepEqual(trackReopens([], [stale], true), [doing('a')])
  assert.deepEqual(trackReopens([todo('a')], [stale], true), [doing('a')])
})

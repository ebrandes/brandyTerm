import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FIRST_ROWS, MORE_ROWS, hiddenAtOpen, hiddenNow, showMore } from './message-window.ts'

test('a short conversation shows everything', () => {
  assert.equal(hiddenAtOpen(0), 0)
  assert.equal(hiddenAtOpen(FIRST_ROWS), 0)
})

test('a long one opens on its end, and new messages hide nothing more', () => {
  const hidden = hiddenAtOpen(600)
  assert.equal(600 - hidden, FIRST_ROWS)
  assert.equal(hiddenNow(hidden, 650), hidden)
})

test('a history that got shorter still shows its end', () => {
  assert.equal(hiddenNow(540, 80), 80 - FIRST_ROWS)
  assert.equal(hiddenNow(540, 3), 0)
})

test('asking for more brings a page, down to the first message', () => {
  assert.equal(showMore(540), 540 - MORE_ROWS)
  assert.equal(showMore(10), 0)
})

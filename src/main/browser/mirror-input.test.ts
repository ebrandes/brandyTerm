import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inputCommands, MAX_TEXT } from './mirror-input.ts'

test('a tap moves, presses and releases at the same point', () => {
  const c = inputCommands({ type: 'tap', x: 10, y: 20 })
  assert.deepEqual(c.map(([, p]) => [p.type, p.x, p.y]), [['mouseMoved', 10, 20], ['mousePressed', 10, 20], ['mouseReleased', 10, 20]])
})

test('typing inserts the text; Enter carries its character', () => {
  assert.deepEqual(inputCommands({ type: 'text', text: 'olá' }), [['Input.insertText', { text: 'olá' }]])
  assert.equal(inputCommands({ type: 'key', key: 'Enter' })[0][1].text, '\r')
})

test('scroll is clamped', () => {
  assert.equal(inputCommands({ type: 'scroll', x: -5, y: 1, dx: 0, dy: 1e9 })[0][1].deltaY, 4000)
})

test('anything else is refused, and the error never repeats what was typed', () => {
  const bad = [null, 'x', {}, { type: 'eval' }, { type: 'tap', x: NaN, y: 1 }, { type: 'key', key: 'F12' }, { type: 'text', text: 'segredo'.repeat(MAX_TEXT) }]
  for (const input of bad) assert.throws(() => inputCommands(input), { message: 'Entrada inválida' })
})

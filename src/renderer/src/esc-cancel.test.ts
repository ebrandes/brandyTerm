import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ESC_WINDOW_MS, escPress, type EscInput } from './esc-cancel.ts'

const press = (over: Partial<EscInput> = {}): EscInput => ({ key: 'Escape', composing: false, repeat: false, now: 1000, target: 't', ...over })

test('the first Esc only arms, the second within the window cancels', () => {
  const first = escPress(press())
  assert.deepEqual(first, { action: 'arm', armed: { target: 't', at: 1000 } })
  assert.deepEqual(escPress(press({ now: 1000 + ESC_WINDOW_MS, armed: first.armed })), { action: 'cancel' })
})

test('a second Esc after the window arms again', () => {
  const late = 1000 + ESC_WINDOW_MS + 1
  assert.deepEqual(escPress(press({ now: late, armed: { target: 't', at: 1000 } })), { action: 'arm', armed: { target: 't', at: late } })
})

test('arming one thread never cancels another', () => {
  assert.equal(escPress(press({ target: 'u', now: 1100, armed: { target: 't', at: 1000 } })).action, 'arm')
})

test('nothing to cancel, IME composition, a held key and other keys do nothing', () => {
  const armed = { target: 't', at: 900 }
  for (const over of [{ target: undefined }, { composing: true }, { repeat: true }, { key: 'Enter' }]) {
    assert.equal(escPress(press({ armed, ...over })).action, 'none', JSON.stringify(over))
  }
})

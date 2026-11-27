import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShortcutRouter, shortcutLabel, type KeyInput } from './browser-shortcuts.ts'

const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput =>
  ({ type: 'keyDown', key: k, meta: false, control: false, shift: false, alt: false, isAutoRepeat: false, ...mods })

for (const [platform, mod] of [['darwin', { meta: true }], ['win32', { control: true }]] as const) {
  test(`${platform}: with the browser in focus the shortcuts act on the browser`, () => {
    const route = createShortcutRouter(platform)
    assert.equal(route(key('r', mod), true), 'reload')
    assert.equal(route(key('F5'), true), 'reload')
    assert.equal(route(key('R', { ...mod, shift: true }), true), 'hard-reload')
    assert.equal(route(key('F5', { shift: true }), true), 'hard-reload')
    assert.equal(route(key('t', mod), true), 'new-tab')
    assert.equal(route(key('w', mod), true), 'close-tab')
  })

  test(`${platform}: outside the browser nothing is taken from the app`, () => {
    const route = createShortcutRouter(platform)
    for (const k of [key('r', mod), key('F5'), key('R', { ...mod, shift: true }), key('t', mod), key('w', mod)]) {
      assert.equal(route(k, false), null)
    }
  })
}

test('the other platform modifier, AltGr, key up and unrelated keys pass through', () => {
  const mac = createShortcutRouter('darwin')
  const win = createShortcutRouter('win32')
  assert.equal(mac(key('r', { control: true }), true), null)
  assert.equal(win(key('r', { meta: true }), true), null)
  assert.equal(win(key('w', { control: true, alt: true }), true), null)
  assert.equal(win(key('w', { control: true, shift: true }), true), null)
  assert.equal(win(key('r', { control: true, type: 'keyUp' }), true), null)
  assert.equal(win(key('c', { control: true }), true), null)
  assert.equal(win(key('r'), true), null)
})

test('holding close-tab never spills into the app after the browser closes', () => {
  const route = createShortcutRouter('darwin')
  assert.equal(route(key('w', { meta: true }), true), 'close-tab')
  assert.equal(route(key('w', { meta: true, isAutoRepeat: true }), true), 'swallow')
  assert.equal(route(key('w', { meta: true, isAutoRepeat: true }), false), 'swallow')
  assert.equal(route(key('w', { meta: true }), false), null)
  assert.equal(route(key('w', { meta: true, isAutoRepeat: true }), false), null)
})

test('labels follow the platform', () => {
  assert.equal(shortcutLabel('darwin', 'new-tab'), '⌘T')
  assert.equal(shortcutLabel('win32', 'new-tab'), 'Ctrl+T')
  assert.equal(shortcutLabel('darwin', 'close-tab'), '⌘W')
  assert.equal(shortcutLabel('win32', 'reload'), 'Ctrl+R')
})

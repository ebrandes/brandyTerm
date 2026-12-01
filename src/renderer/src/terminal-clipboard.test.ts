import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clipboardAction } from './terminal-keys.ts'

const key = (k: string, mods: { ctrl?: boolean; shift?: boolean; meta?: boolean; alt?: boolean } = {}) => ({
  key: k,
  ctrlKey: !!mods.ctrl,
  shiftKey: !!mods.shift,
  metaKey: !!mods.meta,
  altKey: !!mods.alt
})

test('Windows/Linux: Ctrl+V and Ctrl+Shift+V paste', () => {
  assert.equal(clipboardAction(key('v', { ctrl: true }), false, false), 'paste')
  assert.equal(clipboardAction(key('V', { ctrl: true, shift: true }), false, false), 'paste')
})

test('Windows/Linux: Ctrl+C copies only with a selection, otherwise it reaches the program', () => {
  assert.equal(clipboardAction(key('c', { ctrl: true }), true, false), 'copy')
  assert.equal(clipboardAction(key('c', { ctrl: true }), false, false), undefined)
  assert.equal(clipboardAction(key('C', { ctrl: true, shift: true }), false, false), 'copy')
})

test('AltGr (Ctrl+Alt) and plain letters are left alone', () => {
  assert.equal(clipboardAction(key('v', { ctrl: true, alt: true }), false, false), undefined)
  assert.equal(clipboardAction(key('c', { ctrl: true, alt: true }), true, false), undefined)
  assert.equal(clipboardAction(key('v'), false, false), undefined)
})

test('macOS: only Cmd copies and pastes; Ctrl+C and Ctrl+V reach the program', () => {
  assert.equal(clipboardAction(key('c', { meta: true }), false, true), 'copy')
  assert.equal(clipboardAction(key('v', { meta: true }), false, true), 'paste')
  assert.equal(clipboardAction(key('c', { ctrl: true }), true, true), undefined)
  assert.equal(clipboardAction(key('v', { ctrl: true }), false, true), undefined)
})

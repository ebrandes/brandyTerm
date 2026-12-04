import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blockedByModal, drawerToggleKey, modalOpen, openFolderKey } from './drawer-key.ts'

const key = (over: Partial<Parameters<typeof drawerToggleKey>[0]> = {}) => ({
  key: 'b', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, inTerminal: false, ...over
})

test('Ctrl+B fora do terminal alterna a gaveta no Windows/Linux', () => {
  assert.equal(drawerToggleKey(key(), false), true)
  assert.equal(drawerToggleKey(key({ key: 'B' }), false), true)
})

test('Ctrl+B dentro do terminal fica com o terminal', () => {
  assert.equal(drawerToggleKey(key({ inTerminal: true }), false), false)
})

test('no mac o acelerador do menu cuida disso', () => {
  assert.equal(drawerToggleKey(key(), true), false)
})

test('outras combinações não alternam', () => {
  assert.equal(drawerToggleKey(key({ ctrlKey: false }), false), false)
  assert.equal(drawerToggleKey(key({ shiftKey: true }), false), false)
  assert.equal(drawerToggleKey(key({ altKey: true }), false), false)
  assert.equal(drawerToggleKey(key({ key: 'n' }), false), false)
})

test('Ctrl+O fora do terminal abre pasta no Windows/Linux', () => {
  assert.equal(openFolderKey(key({ key: 'o' }), false), true)
  assert.equal(openFolderKey(key({ key: 'O' }), false), true)
})

test('Ctrl+O dentro do terminal fica com o terminal, e no mac é do menu', () => {
  assert.equal(openFolderKey(key({ key: 'o', inTerminal: true }), false), false)
  assert.equal(openFolderKey(key({ key: 'o' }), true), false)
})

test('Ctrl+O com outros modificadores, ou outra letra, não abre pasta', () => {
  assert.equal(openFolderKey(key({ key: 'o', shiftKey: true }), false), false)
  assert.equal(openFolderKey(key({ key: 'o', altKey: true }), false), false)
  assert.equal(openFolderKey(key({ key: 'o', ctrlKey: false }), false), false)
  assert.equal(openFolderKey(key({ key: 'b' }), false), false)
})

test('modalOpen procura um diálogo aria-modal', () => {
  const seen: string[] = []
  const doc = (hit: boolean) => ({ querySelector: (s: string) => (seen.push(s), hit ? {} : null) })
  assert.equal(modalOpen(doc(true)), true)
  assert.equal(modalOpen(doc(false)), false)
  assert.deepEqual(seen, ['[aria-modal="true"]', '[aria-modal="true"]'])
})

test('com um modal aberto o menu não abre nem alterna a gaveta', () => {
  assert.equal(blockedByModal({ open: 'skills' }, true), true)
  assert.equal(blockedByModal({ toggle: true }, true), true)
  assert.equal(blockedByModal({ open: 'skills' }, false), false)
  assert.equal(blockedByModal({ toggle: true }, false), false)
})

test('com um modal aberto os outros comandos do menu seguem', () => {
  assert.equal(blockedByModal({ settings: true }, true), false)
  assert.equal(blockedByModal({ general: true }, true), false)
  assert.equal(blockedByModal({ openFolder: true }, true), false)
})

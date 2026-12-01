import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bindEscape, onBackdrop } from './confirm-dismiss.ts'

const key = (name: string) => Object.assign(new Event('keydown'), { key: name })

test('Esc cancels while the dialog is open, other keys and later presses do not', () => {
  const target = new EventTarget()
  let cancels = 0
  const close = bindEscape(target, () => { cancels++ })
  target.dispatchEvent(key('Enter'))
  assert.equal(cancels, 0)
  target.dispatchEvent(key('Escape'))
  assert.equal(cancels, 1)
  close()
  target.dispatchEvent(key('Escape'))
  assert.equal(cancels, 1)
})

test('only a press on the backdrop itself cancels', () => {
  const back = new EventTarget()
  let cancels = 0
  const press = onBackdrop(() => { cancels++ })
  press({ target: new EventTarget(), currentTarget: back })
  assert.equal(cancels, 0)
  press({ target: back, currentTarget: back })
  assert.equal(cancels, 1)
})

const source = (f: string): string => readFileSync(new URL(f, import.meta.url), 'utf8')

test('the account trash button only asks; removing happens on confirm', () => {
  const panel = source('./AccountsPanel.tsx')
  assert.equal(panel.match(/api\.accounts\.remove\(/g)?.length, 1)
  assert.match(panel, /<button onClick=\{\(\) => setRemoving\(true\)\} title="Remover conta"/)
  assert.match(panel, /onCancel=\{\(\) => setRemoving\(false\)\}/)
  assert.match(panel, /onConfirm=\{\(\) => \{\s*setRemoving\(false\)\s*void api\.accounts\.remove\(a\.id\)/)
})

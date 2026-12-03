import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hiddenMode, keepHidden, type HideableWindow } from './hidden.ts'

test('only a test instance with its own data folder can run hidden', () => {
  assert.equal(hiddenMode({ BRANDY_HIDDEN: '1', BRANDY_USER_DATA: '/tmp/x' }), true)
  assert.equal(hiddenMode({ BRANDY_HIDDEN: '1' }), false)
  assert.equal(hiddenMode({ BRANDY_USER_DATA: '/tmp/x' }), false)
  assert.equal(hiddenMode({ BRANDY_HIDDEN: '0', BRANDY_USER_DATA: '/tmp/x' }), false)
})

test('a hidden window never reaches the screen but the app treats it as in sight', () => {
  const reached: string[] = []
  const events: string[] = []
  const real = (name: string) => () => void reached.push(name)
  const win: HideableWindow = {
    show: real('show'), showInactive: real('showInactive'), hide: real('hide'), focus: real('focus'),
    moveTop: real('moveTop'), restore: real('restore'), isVisible: () => false,
    emit: (e: string) => events.push(e) > 0
  }
  keepHidden(win)
  assert.equal(win.isVisible(), true)
  win.hide()
  assert.equal(win.isVisible(), false)
  win.show()
  assert.equal(win.isVisible(), true)
  win.showInactive()
  win.focus()
  win.moveTop()
  win.restore()
  assert.deepEqual(reached, [])
  assert.deepEqual(events, ['show', 'show'])
})

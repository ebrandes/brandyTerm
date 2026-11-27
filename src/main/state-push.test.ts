import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStatePush } from './state-push.ts'

function setup() {
  const w = { visible: true, minimized: false, destroyed: false, sent: 0 }
  const win = { isDestroyed: () => w.destroyed, isVisible: () => w.visible, isMinimized: () => w.minimized }
  const p = createStatePush({ window: () => win, send: () => void w.sent++ })
  return { w, p }
}

test('changes close together become one send', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { w, p } = setup()
  p.push()
  p.push()
  t.mock.timers.tick(40)
  assert.equal(w.sent, 1)
})

test('nothing is sent while hidden or minimized; one send on coming back', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { w, p } = setup()
  for (const key of ['hidden', 'minimized']) {
    w.visible = key !== 'hidden'
    w.minimized = key === 'minimized'
    const before = w.sent
    for (let i = 0; i < 5; i++) {
      p.push()
      t.mock.timers.tick(40)
    }
    p.resume()
    assert.equal(w.sent, before, key)
    w.visible = true
    w.minimized = false
    p.resume()
    assert.equal(w.sent, before + 1, key)
    p.resume()
    assert.equal(w.sent, before + 1, 'nothing left to send')
  }
})

test('without any window event the held state still arrives', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { w, p } = setup()
  w.visible = false
  p.push()
  t.mock.timers.tick(40)
  w.visible = true
  t.mock.timers.tick(1000)
  assert.equal(w.sent, 1)
  t.mock.timers.tick(5000)
  assert.equal(w.sent, 1)
})

test('a visible window with nothing held is not sent anything by resume', () => {
  const { w, p } = setup()
  p.resume()
  assert.equal(w.sent, 0)
})

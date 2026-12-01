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

/** a clock the test moves along with the timers, and sends that take `cost` ms of it */
function timed(t: { mock: { timers: { tick: (ms: number) => void } } }, cost: number) {
  let clock = 0
  const sent: number[] = []
  const win = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false }
  const p = createStatePush({
    window: () => win,
    send: () => {
      sent.push(clock)
      clock += cost
    },
    now: () => clock
  })
  /** a change every 10ms for `ms` */
  const stream = (ms: number) => {
    for (let i = 0; i < ms / 10; i++) {
      p.push()
      clock += 10
      t.mock.timers.tick(10)
    }
  }
  const quiet = (ms: number) => {
    clock += ms
    t.mock.timers.tick(ms)
  }
  return { p, sent, stream, quiet }
}
const gaps = (sent: number[]) => sent.slice(1).map((at, i) => at - sent[i])

test('cheap sends keep the short delay while changes stream', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { sent, stream } = timed(t, 0)
  stream(1000)
  assert.ok(Math.max(...gaps(sent)) <= 50, String(gaps(sent)))
})

test('expensive sends spread out, up to a limit', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const mid = timed(t, 4)
  mid.stream(1000)
  assert.ok(Math.min(...gaps(mid.sent)) >= 100 && Math.max(...gaps(mid.sent)) <= 120, String(gaps(mid.sent)))
  const huge = timed(t, 50)
  huge.stream(1000)
  assert.ok(Math.max(...gaps(huge.sent)) <= 220, String(gaps(huge.sent)))
})

test('after a quiet moment a change goes out after the short delay again', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { p, sent, quiet } = timed(t, 20)
  p.push()
  quiet(40)
  quiet(1000)
  p.push()
  quiet(40)
  assert.equal(sent.length, 2)
})

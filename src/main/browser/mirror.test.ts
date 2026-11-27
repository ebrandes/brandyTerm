import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { WebContents } from 'electron'
import { Mirror } from './mirror.ts'
import { acquire } from './debugger-hub.ts'
import type { BrowserState } from '../../shared/browser-types.ts'
import type { MirrorPush } from '../../shared/remote/mirror.ts'

function setup(hangs = 0) {
  let stuck = hangs
  const sent: [string, unknown][] = []
  let attached = false
  const dbg = Object.assign(new EventEmitter(), {
    isAttached: () => attached,
    attach: () => { attached = true },
    detach: () => { attached = false },
    sendCommand: async (method: string, params: unknown) => {
      sent.push([method, params])
      if (method === 'Page.getLayoutMetrics') return { cssVisualViewport: { clientWidth: 400, clientHeight: 800 } }
      if (method !== 'Page.captureScreenshot') return {}
      // a window that produces no frames leaves the capture unanswered
      if (stuck-- > 0) return new Promise(() => {})
      return { data: 'still' }
    }
  })
  const wc = { debugger: dbg, isDestroyed: () => false } as unknown as WebContents
  const tab = { id: 7, contents: () => wc }
  const pushes: [string, MirrorPush][] = []
  const allowed = new Set(['a'])
  const held: string[] = []
  const mirror = new Mirror({
    page: {
      hold: id => { held.push('hold ' + id); return () => held.push('release ' + id) },
      state: () => ({ tabs: [], activeId: 7, canGoBack: false, canGoForward: false }) as unknown as BrowserState,
      tabById: id => (id === 7 ? tab : null),
      openTab: () => null,
      activateTab: () => {}
    },
    push: (id, msg) => { pushes.push([id, msg]); return true },
    allowed: id => allowed.has(id)
  })
  const tick = () => new Promise(r => setImmediate(r))
  return { mirror, wc, dbg, sent, pushes, allowed, tick, held, attached: () => attached }
}

test('starting films the active tab and sends a first picture even when no film arrives', async () => {
  const s = setup()
  await s.mirror.start('a')
  await s.tick()
  assert.ok(s.sent.some(([m]) => m === 'Page.startScreencast'))
  assert.deepEqual(s.pushes, [['a', { t: 'frame', tabId: 7, data: 'still', width: 400, height: 800 }]])
  s.dbg.emit('message', {}, 'Page.screencastFrame', { data: 'film', sessionId: 1, metadata: { deviceWidth: 300, deviceHeight: 600 } })
  assert.equal(s.pushes.length, 2)
  s.mirror.stopAll()
  assert.equal(s.attached(), false)
})

test('losing the permission ends the picture and refuses input', async () => {
  const s = setup()
  await s.mirror.start('a')
  await s.tick()
  s.allowed.clear()
  s.mirror.prune()
  assert.equal(s.pushes.at(-1)?.[1].t, 'end')
  await assert.rejects(s.mirror.input('a', { type: 'tap', x: 1, y: 1 }), /Espelho parado/)
  assert.equal(s.attached(), false)
})

test('stopping keeps the attachment the threads are using', async () => {
  const s = setup()
  await acquire(s.wc, 'agent')
  await s.mirror.start('a')
  s.mirror.stop('a')
  assert.equal(s.attached(), true)
})

test('only web addresses are opened, and only on a watched tab', async () => {
  const s = setup()
  assert.throws(() => s.mirror.navigate('a', 'https://x.dev'), /Espelho parado/)
  await s.mirror.start('a')
  assert.throws(() => s.mirror.navigate('a', 'file:///etc/passwd'), /não permitido/)
  await assert.rejects(s.mirror.start('a', 99), /Aba não encontrada/)
  s.mirror.stopAll()
})

test('the watched tab is kept rendering until the phone stops watching', async () => {
  const s = setup()
  await s.mirror.start('a')
  assert.deepEqual(s.held, ['hold 7'])
  s.mirror.stop('a')
  assert.deepEqual(s.held, ['hold 7', 'release 7'])
})

test('a picture that never comes does not block the next ones', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000 })
  const s = setup(1)
  await s.mirror.start('a')
  await s.tick()
  assert.equal(s.pushes.length, 0)
  for (let i = 0; i < 8; i++) {
    t.mock.timers.tick(1000)
    await s.tick()
  }
  assert.equal(s.pushes.at(-1)?.[1].t, 'frame')
  s.mirror.stopAll()
})

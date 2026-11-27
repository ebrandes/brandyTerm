import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { WebContents } from 'electron'
import { acquire, leave, release } from './debugger-hub.ts'

function fake() {
  const log: string[] = []
  let attached = false
  const wc = {
    debugger: {
      isAttached: () => attached,
      attach: () => { attached = true; log.push('attach') },
      detach: () => { attached = false; log.push('detach') },
      sendCommand: async (method: string) => { log.push(method) }
    }
  } as unknown as WebContents
  return { wc, log, attached: () => attached, drop: () => { attached = false } }
}

test('leaving the device emulation keeps the agent console and network on', async () => {
  const f = fake()
  await acquire(f.wc, 'device')
  await acquire(f.wc, 'agent', [['Network.enable', {}]])
  f.log.length = 0
  await release(f.wc, 'device')
  assert.deepEqual(f.log, ['detach', 'attach', 'Network.enable'])
})

test('a later acquire without setup does not forget the setup', async () => {
  const f = fake()
  await acquire(f.wc, 'device')
  await acquire(f.wc, 'agent', [['Network.enable', {}]])
  await acquire(f.wc, 'agent')
  f.log.length = 0
  await release(f.wc, 'device')
  assert.deepEqual(f.log, ['detach', 'attach', 'Network.enable'])
})

test('a setup arriving after a bare acquire runs once', async () => {
  const f = fake()
  await acquire(f.wc, 'agent')
  await acquire(f.wc, 'agent', [['Network.enable', {}]])
  await acquire(f.wc, 'agent', [['Network.enable', {}]])
  assert.deepEqual(f.log, ['attach', 'Network.enable'])
})

test('a lost attachment is recovered with every setup', async () => {
  const f = fake()
  await acquire(f.wc, 'agent', [['Network.enable', {}]])
  f.drop()
  f.log.length = 0
  await acquire(f.wc, 'agent')
  assert.deepEqual(f.log, ['attach', 'Network.enable'])
})

test('the mirror leaving never detaches under the emulation or the agent', async () => {
  const f = fake()
  await acquire(f.wc, 'device')
  await acquire(f.wc, 'mirror', [['Page.enable', {}]])
  f.log.length = 0
  leave(f.wc, 'mirror')
  assert.deepEqual(f.log, [])
  assert.equal(f.attached(), true)
  leave(f.wc, 'device')
  assert.equal(f.attached(), false)
})

test('the last owner leaving detaches for good; a stranger leaving does nothing', async () => {
  const f = fake()
  await acquire(f.wc, 'agent')
  await release(f.wc, 'device')
  assert.equal(f.attached(), true)
  await release(f.wc, 'agent')
  assert.equal(f.attached(), false)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADDRESS_CHECK_MS, publishWith } from './mdns.ts'

function rig() {
  let addrs = ['192.168.1.7']
  const log: string[] = []
  const timers: { fn: () => void; ms: number }[] = []
  /** like multicast-dns: the socket stays on the address it was opened with */
  const open = () => {
    const at = addrs[0]
    if (!at) return null
    return {
      publish: () => { log.push(`announce ${at}`); return { host: 'pc.local', records: () => [] } },
      unpublishAll: () => {},
      destroy: () => { log.push(`close ${at}`) }
    }
  }
  const publish = publishWith(open, () => addrs, {
    setInterval: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t },
    clearInterval: t => { timers.splice(timers.indexOf(t as { fn: () => void; ms: number }), 1) }
  })
  const handle = publish({ name: 'PC', port: 47321, txt: {} })
  return { log, timers, handle, move: (to: string[]) => { addrs = to; timers[0].fn() } }
}

test('the announcement is opened again on the new address when the machine changes IP', () => {
  const { log, timers, handle, move } = rig()
  assert.deepEqual(timers.map(t => t.ms), [ADDRESS_CHECK_MS])
  move(['192.168.1.7'])
  assert.deepEqual(log, ['announce 192.168.1.7'], 'same address: left alone')
  move(['192.168.1.5'])
  assert.deepEqual(log.slice(1), ['close 192.168.1.7', 'announce 192.168.1.5'])
  handle.stop()
  assert.deepEqual(log.slice(3), ['close 192.168.1.5'])
  assert.equal(timers.length, 0)
})

test('losing the network closes the announcement, and it returns with the network', () => {
  const { log, handle, move } = rig()
  move([])
  move([])
  move(['192.168.1.5'])
  assert.deepEqual(log, ['announce 192.168.1.7', 'close 192.168.1.7', 'announce 192.168.1.5'])
  handle.stop()
})

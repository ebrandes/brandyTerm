import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BROWSE_ASK_MS, browseWith, toDiscovered } from './browse.ts'

const txt = { id: 'm1', os: 'mac' }

test('toDiscovered keeps only a private IPv4 and formats ip:port', () => {
  const h = toDiscovered({ name: 'Mac', port: 7777, addresses: ['100.64.0.2', 'fe80::1', '192.168.1.20'], txt })
  assert.deepEqual(h, { name: 'Mac', os: 'mac', address: '192.168.1.20:7777', machineId: 'm1' })
})

test('toDiscovered refuses tunnel/public-only addresses and incomplete txt', () => {
  assert.equal(toDiscovered({ name: 'x', port: 1, addresses: ['100.64.0.2', '8.8.8.8'], txt }), null)
  assert.equal(toDiscovered({ name: 'x', port: 1, addresses: ['10.0.0.2'], txt: { os: 'mac' } }), null)
  assert.equal(toDiscovered({ name: 'x', port: 1, addresses: ['10.0.0.2'], txt: { id: 'a', os: 'beos' } }), null)
})

function fakeBrowse() {
  const calls: string[] = []
  const timers: { fn: () => void; ms: number }[] = []
  const bonjour = {
    find: () => ({
      on: () => {},
      update: () => { calls.push('ask') }
    }),
    destroy: () => { calls.push('destroy') }
  }
  const browse = browseWith(() => bonjour, {
    setInterval: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t },
    clearInterval: t => { timers.splice(timers.indexOf(t as { fn: () => void; ms: number }), 1) }
  })
  return { browse, calls, timers }
}

test('browsing asks again while the list is open: one lost question or answer does not hide a machine', () => {
  const { browse, calls, timers } = fakeBrowse()
  const handle = browse(() => {}, () => {})
  assert.deepEqual(timers.map(t => t.ms), [BROWSE_ASK_MS])
  timers[0].fn()
  timers[0].fn()
  assert.deepEqual(calls, ['ask', 'ask'])
  handle.stop()
  assert.equal(timers.length, 0, 'no question after the list closes')
  assert.deepEqual(calls.slice(2), ['destroy'])
})

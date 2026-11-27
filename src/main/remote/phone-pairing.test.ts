import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openPhonePairing, peerList } from './phone-pairing.ts'

const server = (opened: string[] = []) => ({ openPairing: () => { opened.push('x'); return 'ABCD2345' }, port: () => 4000 })

test('without a LAN address no pairing window is opened', () => {
  const opened: string[] = []
  assert.throws(() => openPhonePairing({ server: server(opened), pub: new Uint8Array(32), addresses: [] }), /rede local/)
  assert.equal(opened.length, 0)
})

test('peers come from paired and discovered computers, the discovered address winning', () => {
  const m = (id: string) => ({ id, name: id, os: 'mac' as const })
  const out = peerList(
    [{ machine: m('a'), online: true, address: '192.168.0.2:1' }, { machine: m('b'), online: false }],
    [{ machineId: 'a', name: 'a', os: 'mac', address: '192.168.0.9:1' }])
  assert.deepEqual(out.map(p => [p.machineId, p.address]), [['a', '192.168.0.9:1']])
})

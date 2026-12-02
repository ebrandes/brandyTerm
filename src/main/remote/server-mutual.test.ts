// Pairing both ways, over a real socket: what the server hands to the side that dials back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newKeyPair, toB64 } from '../../shared/remote/crypto.ts'
import { mutualDialAddress, type MutualPeer } from './mutual-peer.ts'
import { exchange, pairMsg, withHost, type Env } from './server-rig.ts'

const PC = { os: 'windows', name: 'PC', port: 47321 }
const fakeAddress = (_remote: string, port: number): string => `192.168.0.8:${port}`

async function pair(env: Env, over: Record<string, unknown>, code?: string) {
  const key = newKeyPair()
  const open = env.host.openPairing()
  const ws = await env.raw()
  const reply = JSON.parse(await exchange(ws, pairMsg(code ?? open, key, over).text)) as Record<string, unknown>
  return { key, reply }
}

test('pairing a computer reports its key, machine and dial-back address', async () => {
  const got: MutualPeer[] = []
  await withHost(async env => {
    const { key, reply } = await pair(env, PC)
    assert.equal(reply.mutual, true)
    assert.deepEqual(got, [{
      pub: toB64(key.pub),
      machine: { id: '55555555-5555-4555-8555-555555555555', name: 'PC', os: 'windows' },
      address: '192.168.0.8:47321'
    }])
  }, { onMutual: p => got.push(p), mutualAddress: fakeAddress })
})

test('the phone and a wrong code never ask the server to dial back', async () => {
  const got: MutualPeer[] = []
  await withHost(async env => {
    const phone = await pair(env, { os: 'phone', port: 47321 })
    assert.equal(phone.reply.t, 'paired')
    assert.equal('mutual' in phone.reply, false)
    const wrong = await pair(env, PC, '0000-0000-0000-0000')
    assert.equal(wrong.reply.t, 'pair-fail')
    assert.deepEqual(got, [])
  }, { onMutual: p => got.push(p), mutualAddress: fakeAddress })
})

test('a server that cannot dial back does not promise it', async () => {
  await withHost(async env => {
    assert.equal('mutual' in (await pair(env, PC)).reply, false)
  }, { mutualAddress: fakeAddress })
})

test('by default only a private IPv4 peer can be dialed back', async () => {
  const got: MutualPeer[] = []
  await withHost(async env => {
    // the test peer is 127.0.0.1: not a LAN address
    assert.equal('mutual' in (await pair(env, PC)).reply, false)
    assert.deepEqual(got, [])
  }, { onMutual: p => got.push(p) })
  assert.equal(mutualDialAddress('::ffff:192.168.0.8', 47321), '192.168.0.8:47321')
  assert.equal(mutualDialAddress('10.1.2.3', 47321), '10.1.2.3:47321')
  for (const ip of ['127.0.0.1', '8.8.8.8', 'fe80::1', '::1', '']) assert.equal(mutualDialAddress(ip, 47321), null, ip)
})

test('a failing dial-back does not break the pairing', async () => {
  await withHost(async env => {
    const { reply } = await pair(env, PC)
    assert.equal(reply.t, 'paired')
  }, { onMutual: () => { throw new Error('disco cheio') }, mutualAddress: fakeAddress })
})

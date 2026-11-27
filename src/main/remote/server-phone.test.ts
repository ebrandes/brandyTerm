import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closed, exchange, pairMsg, withHost, HOST, type Env } from './server-rig.ts'
import { handlePair } from './host-pairing.ts'
import { wsSocket } from './ws-socket.ts'
import { connectChannel } from '../../shared/remote/channel.ts'
import { REVOKED_TOPIC } from '../../shared/remote/protocol.ts'
import { newKeyPair, toB64, type KeyPair } from '../../shared/remote/crypto.ts'
import { PairingWindow } from '../../shared/remote/pairing.ts'
import { joinCode, parsePhoneLink, phoneLink } from '../../shared/remote/phone-link.ts'

const PHONE = { id: '55555555-5555-4555-8555-555555555555', name: 'Celular', os: 'phone' as const }

/** what the phone page does: the QR part from the link plus the typed characters */
function scan(env: Env): { code: string; typed: string; qr: string } {
  const link = phoneLink('192.168.0.2', env.host.port(), env.trust.ownKey().pub, env.host.openPairing())
  const parsed = parsePhoneLink(new URL(link.url).hash)!
  return { code: joinCode(parsed.qr, link.typed)!, typed: link.typed, qr: parsed.qr }
}

const pair = async (env: Env, code: string, key: KeyPair): Promise<{ t: string; reason?: string }> =>
  JSON.parse(await exchange(await env.raw(), pairMsg(code, key).text))

const dialAs = async (env: Env, key: KeyPair) =>
  connectChannel(wsSocket(await env.raw()), key, env.trust.ownKey().pub, PHONE)

test('a wrong code pairs nothing; the right one pairs once; the reused one is refused', () => withHost(async env => {
  const { code, qr, typed } = scan(env)
  const wrong = joinCode(qr, typed[0] === '0' ? '1' + typed.slice(1) : '0' + typed.slice(1))!
  const key = newKeyPair()
  assert.equal((await pair(env, wrong, key)).t, 'pair-fail')
  assert.equal(env.trust.get(toB64(key.pub), 'client'), undefined)
  assert.equal((await pair(env, code, key)).t, 'paired')
  assert.equal(env.trust.get(toB64(key.pub), 'client')?.os, 'phone')
  assert.equal(env.trust.get(toB64(key.pub), 'client')?.terminal, false)
  const other = newKeyPair()
  assert.equal((await pair(env, code, other)).reason, 'pareamento fechado')
  assert.equal(env.trust.get(toB64(other.pub), 'client'), undefined)
}))

test('an expired code is refused', () => withHost(async env => {
  let now = 0
  const window = new PairingWindow(() => now)
  const code = window.open()
  now = 120_001
  const key = newKeyPair()
  const res = handlePair(pairMsg(code, key).text, { window, code, trust: env.trust, machine: HOST })
  assert.equal(res.paired, false)
  assert.equal(env.trust.get(toB64(key.pub), 'client'), undefined)
}))

test('an unpaired key gets no channel', () => withHost(async env => {
  await assert.rejects(dialAs(env, newKeyPair()))
  assert.equal(env.calls.length, 0)
}))

test('a plain request on an unauthenticated socket reaches nothing', () => withHost(async env => {
  const ws = await env.raw()
  const gone = new Promise<void>(r => ws.once('close', () => r()))
  ws.send(JSON.stringify({ k: 'req', id: 1, channel: 'chat:send', arg: { projectId: 'a' } }))
  await gone
  assert.equal(env.calls.length, 0)
}))

test('a paired phone approves once but never lifts approvals; revoking drops it for good', () => {
  const gone: string[] = []
  return withHost(async env => {
    env.reg.add('thread:approve', () => 'ok', 'pass')
    env.reg.add('thread:allowAll', () => 'ok', 'pass')
    env.reg.add('browser:mirror-tabs', () => 'tabs', 'browser')
    const key = newKeyPair()
    assert.equal((await pair(env, scan(env).code, key)).t, 'paired')
    const ch = await dialAs(env, key)
    assert.equal(await ch.request('thread:approve', { projectId: 'a', decision: 'allow' }), 'ok')
    await assert.rejects(ch.request('thread:approve', { projectId: 'a', decision: 'allowAll' }), /só é possível/)
    await assert.rejects(ch.request('thread:allowAll', { projectId: 'a' }), /só no computador/)
    assert.equal(await ch.request('browser:mirror-tabs', undefined), 'tabs')
    env.trust.setBrowser(toB64(key.pub), false)
    await assert.rejects(ch.request('browser:mirror-tabs', undefined))
    const told: string[] = []
    ch.onPush(topic => told.push(topic))
    const end = closed(ch)
    env.trust.revoke(toB64(key.pub))
    await end
    assert.equal(told.at(-1), REVOKED_TOPIC) // the phone learns why, and stops trying
    await new Promise(r => setTimeout(r, 50))
    assert.deepEqual(gone, [toB64(key.pub)])
    await assert.rejects(dialAs(env, key))
  }, { onGone: id => gone.push(id) })
})

test('without a built page HTTP gives nothing away', () => withHost(async env => {
  const res = await fetch(`http://127.0.0.1:${env.host.port()}/m`)
  assert.equal(res.status, 404)
}))

import test from 'node:test'
import assert from 'node:assert/strict'
import { newKeyPair } from './crypto.ts'
import { newPairingCode, normalizeCode } from './pairing.ts'
import { joinCode, parsePhoneLink, phoneLink } from './phone-link.ts'

test('the QR link and the 6 typed characters rebuild the one-time code and the host key', () => {
  for (let i = 0; i < 20; i++) {
    const key = newKeyPair()
    const code = newPairingCode()
    const { url, typed } = phoneLink('192.168.0.5', 47800, key.pub, code)
    const u = new URL(url)
    assert.equal(u.origin + u.pathname, 'http://192.168.0.5:47800/m')
    assert.equal(typed.length, 6)
    assert.ok(!url.includes(typed) || normalizeCode(code)!.slice(0, 10).includes(typed))
    const link = parsePhoneLink(u.hash)!
    assert.deepEqual([...link.hpub], [...key.pub])
    assert.equal(joinCode(link.qr, typed.toLowerCase()), normalizeCode(code))
  }
})

test('the secret part of the link stays in the fragment', () => {
  const u = new URL(phoneLink('10.0.0.2', 1, newKeyPair().pub, newPairingCode()).url)
  assert.equal(u.search, '')
  assert.equal(u.pathname, '/m')
})

test('an incomplete or foreign input is refused', () => {
  assert.equal(parsePhoneLink(''), null)
  assert.equal(parsePhoneLink('#k=abc&c=0123456789'), null)
  assert.equal(parsePhoneLink('#c=0123456789'), null)
  assert.equal(joinCode('0123456789', 'ABCDE'), null)
  assert.equal(joinCode('0123456789', 'ABCDEFG'), null)
  assert.equal(joinCode('0123456789', 'ABCDE!'), null)
})

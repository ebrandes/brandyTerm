// An authenticated connection tells where that computer is now.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newKeyPair, toB64 } from '../../shared/remote/crypto.ts'
import { withHost } from './server-rig.ts'

test('an authenticated client is reported with its key and the address it came from; others are not', async () => {
  const seen: [string, string][] = []
  await withHost(async env => {
    await assert.rejects(env.connect(newKeyPair()))
    assert.deepEqual(seen, [])
    const ch = await env.connect()
    for (let i = 0; i < 200 && !seen.length; i++) await new Promise(r => setTimeout(r, 5))
    assert.equal(seen.length, 1)
    assert.equal(seen[0][0], toB64(env.client.pub))
    assert.match(seen[0][1], /127\.0\.0\.1$/)
    ch.close()
  }, { onClient: (pub, ip) => seen.push([pub, ip]) })
})

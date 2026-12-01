// The hub tells which connector is running, once per call that really starts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ConnectorError } from './hub.ts'
import { call, setup } from './calls-fixture.ts'

test('a call that runs reports the connector by its saved name, start and end', async () => {
  const s = setup()
  await call(s, { name: 'RAILWAY' })
  assert.deepEqual(s.log.using, ['start Railway', 'end Railway'])
})

test('a denied call and a tools listing use nothing', async () => {
  const s = setup()
  s.setAnswer('deny')
  await assert.rejects(call(s))
  await s.handle({ projectId: 'p1', threadId: 't1' }, s.req('tools', { name: 'Railway' }), new AbortController().signal)
  assert.deepEqual(s.log.using, [])
})

test('a call that fails still ends', async () => {
  const s = setup({ callError: new Error('caiu') })
  await assert.rejects(call(s), { message: 'caiu' })
  assert.deepEqual(s.log.using, ['start Railway', 'end Railway'])
})

test('a login asked in the middle of the call counts once', async () => {
  let n = 0
  const s = setup({ callImpl: async () => { if (!n++) throw new ConnectorError('x', 'login'); return { content: [{ type: 'text', text: 'ok' }] } as never } })
  assert.equal(await call(s), 'ok')
  assert.deepEqual(s.log.using, ['start Railway', 'end Railway'])
})

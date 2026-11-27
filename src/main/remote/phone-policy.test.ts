import test from 'node:test'
import assert from 'node:assert/strict'
import { phoneRefusal } from './phone-policy.ts'

test('a phone allows once or denies, and never lifts approvals', () => {
  assert.equal(phoneRefusal('thread:approve', { decision: 'allow' }), null)
  assert.equal(phoneRefusal('thread:approve', { decision: 'deny' }), null)
  for (const decision of ['always', 'all', 'forever', undefined, 7]) {
    assert.ok(phoneRefusal('thread:approve', { decision }), String(decision))
  }
  assert.ok(phoneRefusal('thread:approve', null))
  assert.ok(phoneRefusal('thread:allowAll', { projectId: 'a', on: true }))
  assert.equal(phoneRefusal('chat:send', { text: 'oi' }), null)
})

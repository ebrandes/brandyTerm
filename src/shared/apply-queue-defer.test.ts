import test from 'node:test'
import assert from 'node:assert/strict'
import { approve, cancel, defer, release, type ApplyItem } from './apply-queue.ts'

const item = (extra: Partial<ApplyItem> = {}): ApplyItem => ({
  id: 'a', projectId: 'p', threadId: 't1', title: 'Um', worktree: '/w', branch: 'b', base: 'x', head: 'y',
  files: [], status: 'approval', createdAt: 'c', ...extra
})

test('defer keeps the item waiting for approval, and approving it later clears the mark', () => {
  const [later] = defer([item()], 'a', 'agora')
  assert.equal(later.status, 'approval')
  assert.equal(later.deferredAt, 'agora')
  assert.equal(later.unsettled, undefined)
  const [ok] = approve([later], 'a')
  assert.equal(ok.status, 'pending')
  assert.equal(ok.deferredAt, undefined)
})

test('only an item waiting for approval can be deferred', () => {
  assert.equal(defer([item({ status: 'pending' })], 'a', 'agora')[0].deferredAt, undefined)
})

test('a decision on a waiting item is left to be settled with its thread', () => {
  assert.equal(approve([item()], 'a')[0].unsettled, 'approved')
  assert.equal(release([item()], 'a')[0].unsettled, 'released')
  assert.equal(cancel([item()], 'a')[0].unsettled, 'discarded')
})

test('without a thread there is nothing to settle', () => {
  assert.equal(approve([item({ threadId: undefined })], 'a')[0].unsettled, undefined)
})

test('discarding an approval not yet settled turns it into discarded', () => {
  assert.equal(cancel(approve([item()], 'a'), 'a')[0].unsettled, 'discarded')
  assert.equal(cancel([item({ status: 'failed' })], 'a')[0].unsettled, undefined)
})

test('a discarded item not yet settled survives the pruning of done ones', () => {
  let items = cancel([item()], 'a')
  for (let n = 0; n < 8; n++) items = cancel([...items, item({ id: `x${n}`, threadId: undefined, status: 'pending' })], `x${n}`)
  assert.ok(items.some((i) => i.id === 'a'))
})

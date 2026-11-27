import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cancelQueued, editQueued, enqueueMessage, holdAll, nextQueued, takeBatch, takeQueued } from './message-queue.ts'
import { restoreProjects } from './restore.ts'
import { archivable } from './archive.ts'
import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Attachment, Project, Thread } from '../shared/types.ts'

const file = { id: 'a', name: 'a.png', path: '/tmp/a.png', kind: 'image', mime: 'image/png', size: 1 } as Attachment
type Owner = { queued?: QueuedMessage[] }
const texts = (o: Owner) => (o.queued ?? []).map((q) => q.text)
const filled = (...list: string[]) => {
  const o: Owner = {}
  for (const text of list) enqueueMessage(o, { text })
  return o
}

test('enqueue keeps order, attachments and raw', () => {
  const o = filled('um')
  const two = enqueueMessage(o, { text: '/review', attachments: [file], raw: true })
  assert.deepEqual(texts(o), ['um', '/review'])
  assert.deepEqual([two.state, two.raw, two.attachments], ['queued', true, [file]])
  assert.notEqual(o.queued![0].id, two.id)
  assert.ok(two.time)
})

test('cancel removes one item and the empty queue disappears from the owner', () => {
  const o = filled('um', 'dois')
  assert.equal(cancelQueued(o, o.queued![0].id), true)
  assert.deepEqual(texts(o), ['dois'])
  assert.equal(cancelQueued(o, 'nada'), false)
  cancelQueued(o, o.queued![0].id)
  assert.equal(o.queued, undefined)
})

test('edit changes the text, keeps the attachments and refuses an empty message', () => {
  const o: Owner = {}
  const a = enqueueMessage(o, { text: 'um', attachments: [file] })
  const b = enqueueMessage(o, { text: 'dois' })
  assert.equal(editQueued(o, a.id, '  corrigido '), true)
  assert.equal(editQueued(o, b.id, '   '), false)
  // with a file, the text may be emptied
  assert.equal(editQueued(o, a.id, ''), true)
  assert.deepEqual(o.queued!.map((q) => [q.text, q.attachments?.length ?? 0]), [['', 1], ['dois', 0]])
  assert.equal(editQueued(o, 'nada', 'x'), false)
})

test('holdAll keeps every item, and held items are never next', () => {
  const o = filled('um', 'dois')
  holdAll(o)
  assert.deepEqual(o.queued!.map((q) => q.state), ['held', 'held'])
  assert.equal(nextQueued(o), undefined)
  enqueueMessage(o, { text: 'três' })
  assert.equal(nextQueued(o)!.text, 'três')
  assert.equal(takeQueued(o, o.queued![0].id)!.text, 'um')
  assert.deepEqual(texts(o), ['dois', 'três'])
})

test('a batch takes the queued items in order; a slash command goes alone', () => {
  const o = filled('um', 'dois')
  enqueueMessage(o, { text: '/review', raw: true })
  enqueueMessage(o, { text: 'quatro' })
  assert.deepEqual(takeBatch(o).map((q) => q.text), ['um', 'dois'])
  assert.deepEqual(takeBatch(o).map((q) => q.text), ['/review'])
  assert.deepEqual(takeBatch(o).map((q) => q.text), ['quatro'])
  assert.deepEqual(takeBatch(o), [])
})

test('restart: what was queued is kept as not sent, for the coordinator and the threads', () => {
  const t = { state: 'running', todos: [], steps: [], messages: [], ...filled('da thread') } as unknown as Thread
  const p = { busy: true, messages: [], threads: [t], ...filled('do coordenador') } as unknown as Project
  restoreProjects([p])
  assert.deepEqual([p.queued![0].state, t.queued![0].state], ['held', 'held'])
})

test('a thread with unsent messages is not archived', () => {
  const t = { state: 'failed', ...filled('não enviada') } as unknown as Thread
  assert.equal(archivable(t), false)
  assert.equal(archivable({ state: 'failed' } as unknown as Thread), true)
})

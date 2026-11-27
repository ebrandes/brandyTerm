import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chainJob, type ChainHost } from './coordinator-queue.ts'
import { enqueueMessage } from './message-queue.ts'
import type { Project } from '../shared/types.ts'
import type { QueuedMessage } from '../shared/queued-message.ts'

const tick = () => new Promise((r) => setTimeout(r, 5))

/** a coordinator whose turns end when the test releases them */
function rig() {
  const p = { id: 'p', busy: false, messages: [], threads: [] } as unknown as Project
  const delivered: string[][] = []
  const errors: string[] = []
  const pending: { done: () => void; fail: (e: Error) => void }[] = []
  const turn = () => new Promise<void>((done, fail) => pending.push({ done, fail }))
  const host: ChainHost = {
    chains: new Map(),
    fail: (_p, text) => errors.push(text),
    touch: () => {},
    deliver: (q, items: QueuedMessage[]) => {
      delivered.push(items.map((item) => item.text))
      chainJob(host, q, turn)
    }
  }
  return { p, host, delivered, errors, pending, turn }
}

test('a busy coordinator gets the whole queue after its turn, together and in order', async () => {
  const r = rig()
  chainJob(r.host, r.p, r.turn)
  await tick()
  assert.equal(r.p.busy, true)
  enqueueMessage(r.p, { text: 'um' })
  enqueueMessage(r.p, { text: 'dois' })
  assert.deepEqual(r.delivered, [])
  r.pending[0].done()
  await tick()
  assert.deepEqual([r.delivered, r.p.queued, r.p.busy], [[['um', 'dois']], undefined, true])
  r.pending[1].done()
  await tick()
  assert.equal(r.p.busy, false)
})

test('the queue waits for every job already chained', async () => {
  const r = rig()
  chainJob(r.host, r.p, r.turn)
  chainJob(r.host, r.p, r.turn)
  enqueueMessage(r.p, { text: 'um' })
  await tick()
  r.pending[0].done()
  await tick()
  assert.deepEqual(r.delivered, [])
  r.pending[1].done()
  await tick()
  assert.deepEqual(r.delivered, [['um']])
})

test('a slash command in the queue goes alone, after what came before it', async () => {
  const r = rig()
  chainJob(r.host, r.p, r.turn)
  enqueueMessage(r.p, { text: 'um' })
  enqueueMessage(r.p, { text: '/compact', raw: true })
  await tick()
  r.pending[0].done()
  await tick()
  assert.deepEqual([r.delivered, r.p.queued!.map((q) => q.text)], [[['um']], ['/compact']])
  r.pending[1].done()
  await tick()
  assert.deepEqual(r.delivered, [['um'], ['/compact']])
})

test('a job that throws leaves the queue as not sent', async () => {
  const r = rig()
  chainJob(r.host, r.p, r.turn)
  enqueueMessage(r.p, { text: 'um' })
  await tick()
  r.pending[0].fail(new Error('quebrou'))
  await tick()
  assert.deepEqual([r.delivered, r.p.queued!.map((q) => q.state), r.p.busy], [[], ['held'], false])
  assert.match(r.errors[0], /quebrou/)
})

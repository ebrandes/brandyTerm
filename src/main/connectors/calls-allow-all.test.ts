// call_connector with the real approvals queue: the project's "permitir tudo" asks nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ThreadApprovals } from '../approvals.ts'
import type { Thread } from '../../shared/types.ts'
import { call, setup, until } from './calls-fixture.ts'

function real() {
  const cards: string[] = []
  let shown: Thread | undefined
  const queue = new ThreadApprovals(() => { if (shown?.approval) cards.push(shown.approval.summary) })
  const approvals = {
    ask: (...a: Parameters<ThreadApprovals['ask']>) => { shown = a[0]; return queue.ask(...a) },
    releaseConnector: () => {},
  }
  return { queue, approvals, cards, thread: () => shown! }
}

test('project allow-all: call_connector runs with no card', async () => {
  const q = real()
  const s = setup({ allowAll: true, approvals: q.approvals })
  assert.equal(await call(s), 'ok')
  assert.deepEqual(q.cards, [])
  assert.equal(s.log.calls.length, 1)
})

test('without project allow-all: call_connector waits on a card', async () => {
  const q = real()
  const s = setup({ allowAll: false, approvals: q.approvals })
  const done = call(s)
  await until(() => !!q.thread()?.approval)
  assert.deepEqual(q.cards, ['Railway · get_logs'])
  assert.equal(s.log.calls.length, 0)
  q.queue.respond(q.thread(), q.thread().approval!.id, 'allow')
  assert.equal(await done, 'ok')
})

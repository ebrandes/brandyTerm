// A choice of model or effort sent to a thread: it holds from the next turn, planning and queue included.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Attachment } from '../shared/types.ts'
import { editMessage, resendMessage, type QueueHost } from './queue-actions.ts'
import { deliverToThread, PLAN_ENDED } from './thread-queue.ts'
import { queueRig as rig, ok, bad, later } from './thread-queue.fixture.ts'

type Rig = ReturnType<typeof rig>
const say = (r: Rig, text: string) => deliverToThread(r.host.msg, r.p, r.t, text, [], false, (prompt, files) => r.start(prompt, true, files), true)
const specs = (r: Rig) => r.runs.map((o) => [o.model, o.effort, o.tools])
const done = ok('feito\nRESUMO: feito', 's2')
const running = { plan: undefined, sessionId: 's1' }

function queueHost(r: Rig): QueueHost {
  r.p.threads.push(r.t)
  return {
    state: { projects: [r.p], agents: [] },
    installed: () => new Map(),
    sendToThread: (_p, _id, text, atts: Attachment[], raw = false, byUser = false) =>
      void deliverToThread(r.host.msg, r.p, r.t, text, atts, raw, (prompt, files) => r.start(prompt, true, files), byUser),
    sendToCoordinator: () => {},
    touch: () => {}
  }
}

test('answering the planner with a choice ends the planning and runs with it', async () => {
  const r = rig([done], { state: 'waiting', sessionId: 's1' })
  say(r, '!haiku-low resposta')
  await r.settle()
  assert.deepEqual(specs(r), [['haiku', 'low', 'work']])
  assert.equal(r.runs[0].prompt, `${PLAN_ENDED}\n\nresposta`)
  assert.deepEqual([r.t.model, r.t.effort, r.t.plan!.done], ['haiku', 'low', true])
  assert.equal(r.t.messages[0].text, 'resposta')
})

for (const [name, first] of [
  ['a plan', ok('**Passos:** um', 's1')],
  ['a final answer', ok('nada a mudar\nRESUMO: nada', 's1')],
  ['a failure', bad]
] as const)
  test(`a choice made while planning survives a planning that ends in ${name}`, async () => {
    const end = later()
    const r = rig([end.result, done, done])
    r.start('planeje', true)
    say(r, '!haiku-low ajuste')
    end.resolve(first)
    await r.settle()
    assert.deepEqual(specs(r).slice(1).map((s) => s.slice(0, 2)), r.runs.slice(1).map(() => ['haiku', 'low']))
    assert.ok(r.runs.length > 1)
    assert.deepEqual([r.t.model, r.t.effort], ['haiku', 'low'])
    assert.ok(r.runs.at(-1)!.prompt.endsWith('ajuste'))
    assert.ok(!r.t.messages.some((m) => m.text.includes('!haiku')))
  })

test('a running turn is not told of a change: the message waits for the next one', async () => {
  const end = later()
  const r = rig([end.result, done], running, { push: true })
  r.start('pedido', true)
  say(r, 'antes')
  say(r, '!haiku-low troque')
  say(r, 'depois')
  r.emit({ kind: 'tool-end' })
  assert.deepEqual(r.pushed, ['antes'])
  assert.equal(r.t.model, 'sonnet')
  r.readAll()
  end.resolve(ok('a\nRESUMO: a', 's1'))
  await r.settle()
  assert.deepEqual(specs(r).map((s) => s.slice(0, 2)), [['sonnet', 'medium'], ['haiku', 'low']])
  assert.equal(r.runs[1].prompt, 'troque\n\ndepois')
})

test('a prefix that changes nothing goes into the running turn without it', () => {
  const r = rig([later().result], running, { push: true })
  r.start('pedido', true)
  say(r, '!sonnet-medium siga')
  r.emit({ kind: 'tool-end' })
  assert.deepEqual(r.pushed, ['siga'])
})

test('an edited message of the line has its prefix checked, taken off and applied; the last one wins', async () => {
  const end = later()
  const r = rig([end.result, done], { ...running, agent: 'claude' }, { push: true })
  const host = queueHost(r)
  r.start('pedido', true)
  say(r, '!haiku-low x')
  say(r, 'y')
  const ref = (n: number) => ({ projectId: 'p', threadId: 't', id: r.t.queued![n].id })
  assert.throws(() => editMessage(host, { ...ref(1), text: '!codex-high y' }), /Esta thread é do Claude/)
  assert.throws(() => editMessage(host, { ...ref(1), text: '!opus-ultra y' }), /não vale/)
  assert.equal(r.t.queued![1].text, 'y')
  editMessage(host, { ...ref(1), text: '!fable-max y' })
  end.resolve(ok('a\nRESUMO: a', 's1'))
  await r.settle()
  assert.deepEqual(specs(r)[1].slice(0, 2), ['fable', 'max'])
  assert.equal(r.runs[1].prompt, 'x\n\ny')
})

test('a message not sent keeps its choice when sent again', async () => {
  const end = later()
  const r = rig([end.result, done], running)
  const host = queueHost(r)
  r.start('pedido', true)
  say(r, '!haiku-low x')
  end.resolve(bad)
  await r.settle()
  assert.equal(r.t.model, 'sonnet')
  resendMessage(host, { projectId: 'p', threadId: 't', id: r.t.queued![0].id })
  await r.settle()
  assert.deepEqual([r.runs[1].model, r.runs[1].effort, r.runs[1].prompt], ['haiku', 'low', 'x'])
})

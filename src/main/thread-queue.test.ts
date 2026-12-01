import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enqueueMessage } from './message-queue.ts'
import { followUp } from './thread-queue.ts'
import { queueRig as rig, ok, bad, later } from './thread-queue.fixture.ts'
import type { Attachment } from '../shared/types.ts'

const plain = { plan: undefined, sessionId: 's1' }
const file = { id: 'a', name: 'a.png', path: '/tmp/a.png', kind: 'image', mime: 'image/png', size: 1 } as Attachment
const chat = (r: ReturnType<typeof rig>) => r.t.messages.map((m) => `${m.author}:${m.text}`)

test('Claude: queued messages go in at the next tool boundary, in order, and enter the chat then', async () => {
  const end = later()
  const r = rig([end.result], plain, { push: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  enqueueMessage(r.t, { text: 'dois' })
  assert.deepEqual([r.pushed.length, r.t.messages.length], [0, 0])
  r.emit({ kind: 'activity', text: 'Bash ls' })
  assert.equal(r.pushed.length, 0)
  r.emit({ kind: 'tool-end' })
  assert.deepEqual(r.pushed, ['um', 'dois'])
  assert.deepEqual(chat(r), ['user:um', 'user:dois'])
  assert.equal(r.t.queued, undefined)
  r.readAll()
  end.resolve(ok('feito\nRESUMO: feito', 's1'))
  await r.settle()
  assert.deepEqual([r.runs.length, r.t.state, r.finished.length], [1, 'done', 1])
})

test('Codex (no push): the queue goes at the end of the turn, same session, joined in order', async () => {
  const end = later()
  const r = rig([end.result, ok('segundo\nRESUMO: ok', 's1')], { ...plain, agent: 'codex' })
  r.start('pedido', false)
  enqueueMessage(r.t, { text: 'um' })
  enqueueMessage(r.t, { text: 'dois', attachments: [file] })
  r.emit({ kind: 'tool-end' })
  assert.deepEqual([r.t.queued!.length, r.t.messages.length], [2, 0])
  end.resolve(ok('primeiro\nRESUMO: ok', 's1'))
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.prompt, o.sessionId]), [['pedido', 's1'], ['um\n\ndois', 's1']])
  assert.deepEqual(r.runs[1].attachments, [file])
  assert.deepEqual(chat(r), ['agent:primeiro\nRESUMO: ok', 'user:um', 'user:dois', 'agent:segundo\nRESUMO: ok'])
  // only the end of the continuation counts as the thread stopping; a request the coordinator opened still gets its synthesis
  assert.deepEqual([r.finished, r.log.filter((x) => x === 'reporter.afterRun').length], [[false], 1])
})

test('a slash command waits for the end of the turn and starts its own prompt', async () => {
  const end = later()
  const r = rig([end.result, ok('a\nRESUMO: ok', 's1'), ok('b\nRESUMO: ok', 's1')], plain, { push: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: '/review', raw: true })
  enqueueMessage(r.t, { text: 'depois' })
  r.emit({ kind: 'tool-end' })
  assert.equal(r.pushed.length, 0)
  end.resolve(ok('primeiro\nRESUMO: ok', 's1'))
  await r.settle()
  assert.deepEqual(r.runs.map((o) => o.prompt), ['pedido', '/review', 'depois'])
})

test('a failed turn keeps the queue as not sent and starts nothing', async () => {
  const end = later()
  const r = rig([end.result], { ...plain, agent: 'codex' })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  end.resolve(bad)
  await r.settle()
  assert.deepEqual([r.runs.length, r.t.state, r.t.queued!.map((q) => [q.text, q.state])], [1, 'failed', [['um', 'held']]])
})

test('a turn that ends with a question keeps the queue as not sent', async () => {
  const end = later()
  const r = rig([end.result], plain)
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  end.resolve(ok('PERGUNTA: qual banco?', 's1'))
  await r.settle()
  assert.deepEqual([r.runs.length, r.t.state, r.t.queued![0].state], [1, 'waiting', 'held'])
})

test('a pushed message the agent never read goes back to the queue when the turn fails', async () => {
  const end = later()
  const r = rig([end.result], plain, { push: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  enqueueMessage(r.t, { text: 'dois' })
  r.emit({ kind: 'tool-end' })
  r.read(0)
  end.resolve(bad)
  await r.settle()
  assert.deepEqual(chat(r).filter((x) => x.startsWith('user')), ['user:um'])
  assert.deepEqual(r.t.queued!.map((q) => [q.text, q.state]), [['dois', 'held']])
})

test('a pushed message dropped by the CLI in a good turn is sent again at the end', async () => {
  const end = later()
  const r = rig([end.result, ok('ok\nRESUMO: ok', 's1')], plain, { push: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  r.emit({ kind: 'tool-end' })
  end.resolve(ok('primeiro\nRESUMO: ok', 's1'))
  await r.settle()
  assert.deepEqual(r.runs.map((o) => o.prompt), ['pedido', 'um'])
  assert.equal(chat(r).filter((x) => x === 'user:um').length, 1)
})

test('cancel: the unread message returns at once, as not sent', async () => {
  const end = later()
  const r = rig([end.result], plain, { push: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  r.emit({ kind: 'tool-end' })
  r.t.state = 'cancelled'
  r.host.handles.get('t')!.cancel()
  assert.deepEqual([r.t.queued!.map((q) => q.state), r.t.messages.length], [['held'], 0])
  end.resolve(bad)
  await r.settle()
  assert.deepEqual([r.runs.length, r.t.queued!.length], [1, 1])
})

test('the planning phase takes nothing mid-turn; the execution does', async () => {
  const plan = later()
  const exec = later()
  const r = rig([plan.result, exec.result], {}, { push: true })
  r.start('PROMPT DE PLANO', false)
  enqueueMessage(r.t, { text: 'um' })
  r.emit({ kind: 'tool-end' })
  assert.equal(r.pushed.length, 0)
  plan.resolve(ok('1. mexer em `a.ts`', 's-plan'))
  await r.settle()
  r.emit({ kind: 'tool-end' })
  assert.deepEqual(r.pushed, ['um'])
})

test('a refused push leaves the message queued, in order', () => {
  const r = rig([later().result], plain, { push: true, refuse: true })
  r.start('pedido', true)
  enqueueMessage(r.t, { text: 'um' })
  enqueueMessage(r.t, { text: 'dois' })
  r.emit({ kind: 'tool-end' })
  assert.deepEqual([r.t.queued!.map((q) => q.text), r.t.messages.length], [['um', 'dois'], 0])
})

test('a thread that ran out of context resumes in a new session with the plan, the handoff and the message', () => {
  const r = rig([], { state: 'failed', plan: { model: 'fable', effort: 'medium', done: true, text: '1. varrer temporários' }, handoff: 'JÁ FEITO: a.ts' })
  const sent = followUp(r.p, r.t, 'Continue de onde parou.', [], false)
  const at = ['1. varrer temporários', 'JÁ FEITO: a.ts', 'Continue de onde parou.'].map((x) => sent.prompt.indexOf(x))
  assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2], String(at))
  assert.equal(followUp(r.p, r.t, '/review', [], true).prompt, '/review')
  r.t.sessionId = 's2'
  assert.equal(followUp(r.p, r.t, 'oi', [], false).prompt, 'oi')
})

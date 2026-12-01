import test from 'node:test'
import assert from 'node:assert/strict'
import { bindApplyPending } from './apply-pending.ts'
import { setup } from './apply-queue.fixture.ts'
import { thread } from './thread-report-fixture.ts'
import { awaitUser, openDecision } from './settle.ts'
import { OPEN_DECISION } from '../shared/apply-pending.ts'
import { cardQuestion } from '../shared/ask-question.ts'
import type { Thread } from '../shared/types.ts'

const QUESTION = `${OPEN_DECISION}aguarda sua aprovação na fila para entrar no app`

async function world(over: Partial<Thread> = {}) {
  const s = setup()
  const t = thread({ state: 'running', ...over })
  s.project.threads.push(t)
  s.project.synthesized = []
  const calls: string[] = []
  const q = s.open()
  await q.start()
  const bind = (queue = q) => bindApplyPending(s.host, queue, {
    reporter: { report: () => (calls.push('report'), true) },
    synthesize: (_p, id) => void calls.push(`synthesize ${id}`),
    pump: () => void calls.push('pump'),
    touch: () => s.host.touch()
  })
  let unbind = bind()
  const ask = (name = 'um') => q.request('p', 't1', { worktree: s.worktree(name), title: name })
  const wait = (text = QUESTION) => {
    awaitUser(t, { text })
    s.host.touch()
  }
  const end = () => { unbind(); q.stop(); s.cleanup() }
  return { s, t, q, calls, ask, wait, end, bind, unbind: () => unbind(), rebind: (next: typeof q) => { unbind = bind(next) } }
}

test('the question of a summary that waits for the queue is the one the rule matches', () => {
  assert.equal(openDecision('aguarda sua aprovação na fila para entrar no app')?.text, QUESTION)
})

test('approving in the queue resolves the thread that waited on it', async () => {
  const w = await world()
  await w.ask()
  w.t.messages.push(w.s.host.msg('agent', 'feito\nRESUMO: tema pronto, aguarda sua aprovação na fila.'))
  w.wait()
  w.q.approve(w.q.list()[0].id)
  assert.equal(w.t.state, 'done')
  assert.equal(w.t.question, undefined)
  assert.equal(w.t.resolved, true)
  assert.equal(w.t.note, 'Aplicação aprovada por você')
  assert.match(w.t.summary!, /tema pronto.*Aplicação aprovada por você/)
  assert.deepEqual(w.t.askClosed, { question: QUESTION, label: 'Aplicação aprovada por você' })
  assert.deepEqual(w.calls, ['synthesize r1', 'pump'])
  assert.ok(!w.s.project.messages.some((m) => m.text.includes('Aplicação aprovada por você')), 'no echo in the coordinator chat')
  assert.equal(w.q.decisions().length, 0)
  w.end()
})

test('discarding resolves it too, and a synthesized request spends no report', async () => {
  const w = await world()
  w.s.project.synthesized.push('r1')
  await w.ask()
  w.wait()
  w.q.cancel(w.q.list()[0].id)
  assert.equal(w.t.state, 'done')
  assert.equal(w.t.note, 'Aplicação descartada por você')
  assert.deepEqual(w.calls, ['pump'])
  w.end()
})

test('Deixar para depois keeps the item visible and approvable and the thread waiting', async () => {
  const w = await world()
  await w.ask()
  w.wait()
  const id = w.q.list()[0].id
  w.q.defer(id)
  assert.equal(w.t.state, 'waiting')
  assert.equal(w.q.list()[0].status, 'approval')
  assert.ok(w.s.host.state.applyQueue!.items[0].deferredAt)
  await w.s.idle(w.q)
  assert.equal(w.s.landed('um'), false)
  assert.ok(w.s.open().list()[0].deferredAt, 'persisted')
  w.q.approve(id)
  assert.equal(w.t.state, 'done')
  await w.s.idle(w.q)
  assert.equal(w.s.landed('um'), true)
  w.end()
})

test('a decision taken while the thread still runs settles when it stops to wait', async () => {
  const w = await world()
  await w.ask()
  w.q.approve(w.q.list()[0].id)
  assert.equal(w.t.state, 'running')
  assert.equal(w.q.decisions().length, 1)
  w.wait()
  assert.equal(w.t.state, 'done')
  assert.equal(w.q.decisions().length, 0)
  w.end()
})

test('while its report is being written the thread is not settled yet', async () => {
  const w = await world({ state: 'done', reporting: true })
  await w.ask()
  w.q.approve(w.q.list()[0].id)
  assert.equal(w.q.decisions().length, 1)
  w.t.reporting = false
  w.wait()
  assert.equal(w.t.state, 'done')
  assert.equal(w.t.askClosed?.question, QUESTION)
  w.end()
})

test('the thread stays pending while another of its items waits for approval', async () => {
  const w = await world()
  await w.ask('um')
  await w.ask('dois')
  w.wait()
  const [a, b] = w.q.list()
  w.q.approve(a.id)
  assert.equal(w.t.state, 'waiting')
  w.q.cancel(b.id)
  assert.equal(w.t.state, 'done')
  w.end()
})

test('an unrelated question is never answered by the queue', async () => {
  const w = await world()
  await w.ask()
  w.wait('Qual cor usar?')
  w.q.approve(w.q.list()[0].id)
  assert.equal(w.t.state, 'waiting')
  assert.equal(w.q.decisions().length, 0)
  w.end()
})

test('a decision saved before a restart is settled when the app comes back', async () => {
  const w = await world()
  await w.ask()
  w.wait()
  w.unbind()
  w.q.approve(w.q.list()[0].id)
  w.q.stop()
  const again = w.s.open()
  await again.start()
  w.rebind(again)
  assert.equal(w.t.state, 'done')
  w.end()
})

test('the thread keeps its card, closed, after the queue resolves it', () => {
  const t = thread({ state: 'done', askClosed: { question: QUESTION, label: 'x' } })
  const m = { id: 'm', author: 'agent' as const, time: 'now', text: 'feito' }
  t.messages.push(m)
  assert.equal(cardQuestion(t, m)?.text, QUESTION)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { concludeThread, type ConcludeHost } from './thread-conclude.ts'
import { ThreadReporter } from './thread-report.ts'
import { fakeHost, flush, project, thread } from './thread-report-fixture.ts'

function setup(over: Parameters<typeof thread>[0]) {
  const f = fakeHost()
  const reporter = new ThreadReporter(f.host)
  const t = thread(over)
  const p = project(t)
  p.synthesized = []
  const calls: string[] = []
  const host: ConcludeHost = {
    reporter,
    synthesize: (_p, id) => calls.push(`synthesize ${id}`),
    pump: () => calls.push('pump'),
    touch: () => calls.push('touch')
  }
  return { f, t, p, host, calls }
}

test('a waiting thread becomes resolved, with no question, and its request is synthesized', () => {
  const { t, p, host, calls, f } = setup({ state: 'waiting', question: { text: 'Qual?' }, summary: undefined })
  concludeThread(host, p, t)
  assert.equal(t.state, 'done')
  assert.equal(t.resolved, true)
  assert.equal(t.question, undefined)
  assert.equal(t.note, 'Concluída por você')
  assert.equal(t.summary, 'Concluída por você')
  assert.deepEqual(calls, [`synthesize ${t.requestId}`, 'pump', 'touch'])
  assert.equal(f.runs.length, 0)
})

test('with the request already synthesized, a report tells the main chat and cannot reopen the thread', async () => {
  const { t, p, host, f } = setup({ state: 'waiting', question: { text: 'Qual?' } })
  p.synthesized = [t.requestId]
  concludeThread(host, p, t)
  assert.equal(f.runs.length, 1)
  f.runs[0].resolve({ ok: true, text: 'FEITO: f\nPENDENTE: falta você decidir qual banco usar' })
  await flush()
  assert.equal(t.state, 'done')
  assert.equal(t.question, undefined)
  assert.equal(p.messages.length, 1)
  assert.equal(p.messages[0].ask, undefined)
})

test('a done thread with something pending is closed', () => {
  const { t, p, host } = setup({ state: 'done', pending: 'testes', summary: 'feito' })
  p.synthesized = [t.requestId]
  concludeThread(host, p, t)
  assert.equal(t.pending, undefined)
  assert.equal(t.resolved, true)
  assert.equal(t.summary, 'feito')
})

test('running, queued, failed and set-aside threads are left alone', () => {
  for (const over of [{ state: 'running' }, { state: 'queued' }, { state: 'failed' }, { state: 'done', retired: { reason: 'discarded' as const, at: '' } }] as const) {
    const { t, p, host, calls } = setup(over)
    concludeThread(host, p, t)
    assert.equal(t.state, over.state)
    assert.deepEqual(calls, [])
  }
})

test('messages other threads left for after the answer are held when the user closes the thread instead', () => {
  const { t, p, host } = setup({ state: 'waiting', question: { text: 'Qual?' } })
  t.queued = [{ id: 'q', text: '[Mensagem do gerente de threads]\nleia o arquivo', time: '', state: 'queued' }]
  concludeThread(host, p, t)
  assert.equal(t.queued[0].state, 'held')
})

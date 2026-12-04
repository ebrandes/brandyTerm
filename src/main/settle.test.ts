import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NO_REPLY, settleThread } from './settle.ts'
import type { Message, Thread } from '../shared/types.ts'

const THRASH =
  'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row. A file being read or a tool output is likely too large for the context window. Try reading in smaller chunks, or use /clear to start fresh.'
const msg = (author: Message['author'], text: string, extra?: Partial<Message>) => ({ id: 'm', author, text, time: '', ...extra }) as Message
const thread = (over: Partial<Thread> = {}) =>
  ({
    state: 'running', sessionId: 's1', messages: [], todos: [],
    tasks: [{ text: 'a', status: 'completed' }, { text: 'b', status: 'in_progress' }],
    files: [{ path: 'src/a.ts', op: 'edit', at: '1' }],
    ...over
  }) as unknown as Thread
const failed = (error: string) => ({ kind: 'done' as const, ok: false, text: '', error })
const answered = (text: string) => ({ kind: 'done' as const, ok: true, text })

test('a thrashing session is explained in Portuguese, kept as a handoff and dropped', () => {
  const t = thread()
  settleThread(t, failed(THRASH), msg)
  assert.deepEqual([t.state, t.sessionId], ['failed', undefined])
  assert.match(t.note!, /^Contexto esgotado/)
  assert.ok(t.handoff!.includes('src/a.ts') && t.handoff!.includes('[em andamento] b'))
  const [m] = t.messages
  assert.deepEqual([m.author, m.isError], ['system', true])
  assert.match(m.text, /1 de 2 tarefas concluídas/)
  assert.match(m.text, /1 arquivo alterado/)
  assert.match(m.text, /Continuar em sessão nova/)
  assert.ok(m.text.endsWith(`Detalhe técnico: ${THRASH}`))
  assert.doesNotMatch(m.text, /threads menores/)
})

test('a second time in a row suggests splitting the work', () => {
  const t = thread()
  settleThread(t, failed(THRASH), msg)
  t.state = 'running'
  settleThread(t, failed(THRASH), msg)
  assert.match(t.messages[1].text, /threads menores/)
})

test('other failures stay as they were and keep the session', () => {
  const t = thread()
  settleThread(t, failed('claude saiu com código 1'), msg)
  assert.deepEqual([t.state, t.sessionId, t.handoff, t.messages[0].text], ['failed', 's1', undefined, 'Falhou: claude saiu com código 1'])
})

test('the handoff ends once a session gets going again', () => {
  const answeredThread = thread({ handoff: 'antes' })
  settleThread(answeredThread, answered('RESUMO: feito'), msg)
  assert.equal(answeredThread.handoff, undefined)
  const otherFailure = thread({ handoff: 'antes' })
  settleThread(otherFailure, failed('limite'), msg)
  assert.equal(otherFailure.handoff, undefined)
  const neverStarted = thread({ handoff: 'antes', sessionId: undefined })
  settleThread(neverStarted, failed('limite'), msg)
  assert.equal(neverStarted.handoff, 'antes')
})

test('a turn that ends without an answer is not a resolved thread', () => {
  const t = thread({ summary: 'o que já tinha', handoff: 'antes' })
  settleThread(t, answered('  \n'), msg)
  assert.deepEqual([t.state, t.resolved, t.pending, t.summary, t.handoff], ['done', false, NO_REPLY, 'o que já tinha', 'antes'])
  assert.deepEqual(t.messages.map((m) => [m.author, m.text]), [['system', NO_REPLY]])
})

test('a command may end without any text and still count as done', () => {
  const t = thread({ messages: [msg('user', '/compact')] })
  settleThread(t, answered(''), msg)
  assert.deepEqual([t.state, t.resolved, t.pending, t.messages.length], ['done', true, undefined, 1])
})

const PROMISE = 'Código escrito. Quando a medição acabar, continuo sozinho: faço o commit.'

test('a turn that promises to go on is stopped halfway, not done', () => {
  const t = thread()
  settleThread(t, answered(PROMISE), msg)
  assert.deepEqual([t.state, t.resolved, t.pending, t.summary], ['interrupted', false, undefined, undefined])
  assert.match(t.note!, /^Parou no meio: /)
  assert.deepEqual(t.messages.map((m) => m.author), ['agent', 'system'])
  assert.match(t.messages[1].text, /Retomar/)
})

test('no answer with a step in progress or a background task is stopped halfway', () => {
  const step = thread({ todos: [{ text: 'medir', status: 'in_progress' }] })
  settleThread(step, answered(''), msg)
  assert.deepEqual([step.state, step.resolved], ['interrupted', false])
  assert.deepEqual(step.messages.map((m) => m.author), ['system'])
  const bg = thread()
  settleThread(bg, { ...answered(''), background: ['npm run perf'] }, msg)
  assert.equal(bg.state, 'interrupted')
  assert.match(bg.note!, /npm run perf/)
})

test('a final answer with something left running is done, with it pending', () => {
  const t = thread()
  settleThread(t, { ...answered('**O que mudou:** servidor no ar.\nRESUMO: no ar'), background: ['npm run dev'] }, msg)
  assert.deepEqual([t.state, t.resolved], ['done', false])
  assert.match(t.pending!, /segundo plano.*npm run dev/)
})

test('a question wins over a promise, and a queued message goes on to the next turn', () => {
  const asking = thread()
  settleThread(asking, answered(`${PROMISE}\n\nPERGUNTA: qual banco?`), msg)
  assert.equal(asking.state, 'waiting')
  const queued = thread({ queued: [{ id: 'q', text: 'e agora?', time: '', state: 'queued' }] })
  settleThread(queued, answered(PROMISE), msg)
  assert.equal(queued.state, 'done')
})

test('CONFERIR is kept for the user without holding the thread', () => {
  const t = thread()
  settleThread(t, answered('RESUMO: x\nCONFERIR: y'), msg)
  assert.deepEqual([t.state, t.resolved, t.review, t.pending], ['done', true, 'y', undefined])
})

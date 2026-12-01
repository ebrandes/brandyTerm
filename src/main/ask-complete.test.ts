import test from 'node:test'
import assert from 'node:assert/strict'
import { extractQuestion } from '../shared/ask-question.ts'
import { NO_REASON } from '../shared/ask-context.ts'
import { OPEN_DECISION } from '../shared/apply-pending.ts'
import type { Thread } from '../shared/types.ts'
import { postQuestion, publishUnfinished } from './ask-complete.ts'
import { awaitUser } from './settle.ts'
import { completeAskPrompt } from './thread-report-text.ts'
import { COMPLETE_TIMEOUT_MS, ThreadReporter } from './thread-report.ts'
import { fakeHost, flush, project, thread } from './thread-report-fixture.ts'

const FULL = [
  'CONTEXTO: Eu ligava o botão de pagar e há dois provedores possíveis.',
  'PERGUNTA: Qual provedor uso?',
  'MOTIVO: A escolha muda a taxa e não dá para trocar sem refazer a tela.',
  'OPCOES: *Asaas | Stripe',
  'EFEITOS: aceita Pix | aceita cartão de fora'
].join('\n')
const POOR = 'Li o fluxo e achei dois provedores.\n\nPERGUNTA: Qual provedor uso?\nOPCOES: *Asaas | Stripe'

function setup(reply: string, extra: Partial<Thread> = {}) {
  const f = fakeHost()
  const reporter = new ThreadReporter(f.host)
  const t = thread({ title: 'Pagamento', objective: 'Ligar o pagamento da loja', ...extra })
  const p = project(t)
  const q = extractQuestion(reply)!
  awaitUser(t, q)
  postQuestion({ msg: f.host.msg, touch: f.host.touch, reporter }, p, t, q, reply)
  return { f, reporter, t, p, q }
}

test('a complete question goes straight to the coordinator chat, with no extra turn', () => {
  const { f, t, p } = setup(FULL)
  assert.equal(f.runs.length, 0)
  assert.equal(p.messages.length, 1)
  const ask = p.messages[0].ask!
  assert.equal(ask.threadId, 't1')
  assert.equal(ask.title, 'Pagamento')
  assert.equal(ask.objective, 'Ligar o pagamento da loja')
  assert.deepEqual(ask.effects, ['aceita Pix', 'aceita cartão de fora'])
  assert.match(p.messages[0].text, /Pagamento/)
  assert.equal(t.note, 'Aguardando sua resposta')
})

test('a poor question goes back to the thread once; the card shows the rewrite', async () => {
  const { f, t, p, q } = setup(POOR)
  assert.equal(p.messages.length, 0, 'nothing raw reaches the user')
  assert.equal(f.runs.length, 1)
  assert.equal(f.runs[0].prompt, completeAskPrompt(q, ['a linha CONTEXTO', 'a linha MOTIVO', 'a linha EFEITOS (um efeito por opção)']))
  assert.equal(t.state, 'waiting')
  assert.equal(t.question?.preparing, true)
  assert.equal(t.note, 'Preparando a pergunta…')
  f.runs[0].resolve({ ok: true, text: FULL })
  await flush()
  assert.equal(p.messages.length, 1)
  assert.equal(p.messages[0].ask!.why, 'A escolha muda a taxa e não dá para trocar sem refazer a tela.')
  assert.equal(t.question?.preparing, undefined)
  assert.equal(t.question?.text, p.messages[0].ask!.question, 'the card can be answered')
  assert.equal(t.note, 'Aguardando sua resposta')
  assert.equal(f.runs.length, 1)
})

for (const [name, answer] of [
  ['fails', { ok: false, text: '', error: 'caiu' }],
  ['says nothing useful', { ok: true, text: 'Certo.' }]
] as const)
  test(`when the rewrite ${name} the app completes the original question, without a second turn`, async () => {
    const { f, p } = setup(POOR)
    f.runs[0].resolve(answer)
    await flush()
    assert.equal(f.runs.length, 1)
    assert.equal(p.messages.length, 1)
    const ask = p.messages[0].ask!
    assert.equal(ask.question, 'Qual provedor uso?')
    assert.equal(ask.context, 'Antes de perguntar, escreveu: Li o fluxo e achei dois provedores.')
    assert.equal(ask.why, NO_REASON)
    assert.equal(ask.effects, undefined)
  })

test('a rewrite that is still poor is completed by the app, keeping what the thread improved', async () => {
  const { f, p } = setup(POOR)
  f.runs[0].resolve({ ok: true, text: 'PERGUNTA: Qual provedor de pagamento uso na loja?\nMOTIVO: muda a taxa\nOPCOES: *Asaas | Stripe' })
  await flush()
  assert.equal(f.runs.length, 1)
  const ask = p.messages[0].ask!
  assert.equal(ask.question, 'Qual provedor de pagamento uso na loja?')
  assert.equal(ask.why, 'muda a taxa')
  assert.match(ask.context!, /achei dois provedores/)
})

test('a rewrite that loses a question is ignored', async () => {
  const { f, p } = setup('PERGUNTA: Qual cor?\nPERGUNTA: Qual fonte?')
  f.runs[0].resolve({ ok: true, text: 'PERGUNTA: Qual cor?' })
  await flush()
  assert.equal(p.messages[0].ask!.question, 'Qual cor?')
  assert.equal(p.messages[0].ask!.more?.length, 1)
})

test('the user answering in the thread during the rewrite discards it: no card', async () => {
  const { f, reporter, t, p } = setup(POOR)
  // what delivering a message to the thread does, before its turn takes the session
  t.question = undefined
  t.state = 'running'
  reporter.cancel(t.id)
  f.runs[0].resolve({ ok: true, text: FULL })
  await flush()
  assert.equal(f.runs[0].cancelled, true)
  assert.equal(p.messages.length, 0)
  assert.equal(t.question, undefined)
})

test('concluding the thread during the rewrite lets its summary run and shows no card', async () => {
  const { f, reporter, t, p } = setup(POOR)
  t.state = 'done'
  t.question = undefined
  assert.equal(reporter.writing(t.id), false, 'a rewrite is not a summary')
  assert.equal(reporter.report(p, t, 'curto', undefined, true), true)
  assert.equal(f.runs[0].cancelled, true)
  assert.equal(p.messages.length, 0)
})

test('a rewrite that takes too long is dropped and the app completes the question', (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] })
  const { f, p } = setup(POOR)
  c.mock.timers.tick(COMPLETE_TIMEOUT_MS)
  assert.equal(f.runs[0].cancelled, true)
  assert.equal(p.messages.length, 1)
  assert.equal(p.messages[0].ask!.why, NO_REASON)
})

test('without a session the app completes the question right away', () => {
  const { f, p } = setup(POOR, { sessionId: undefined })
  assert.equal(f.runs.length, 0)
  assert.equal(p.messages[0].ask!.why, NO_REASON)
})

test('a request to approve in the queue is not sent back', () => {
  const f = fakeHost()
  const t = thread()
  const p = project(t)
  const q = { text: `${OPEN_DECISION}falta você aprovar o patch na fila` }
  awaitUser(t, q)
  postQuestion({ msg: f.host.msg, touch: f.host.touch, reporter: new ThreadReporter(f.host) }, p, t, q, 'RESUMO: falta você aprovar o patch na fila')
  assert.equal(f.runs.length, 0)
  assert.equal(p.messages[0].ask!.question, q.text)
  assert.equal(p.messages[0].ask!.why, NO_REASON)
})

test('a question left unfinished by a closed app is completed on restore', () => {
  const q = extractQuestion(POOR)!
  const t = thread({ state: 'waiting', question: { ...q, preparing: true }, messages: [{ id: 'r', author: 'agent', time: 'now', text: POOR }] })
  const p = project(t)
  publishUnfinished(p, fakeHost().host.msg)
  assert.equal(t.question?.preparing, undefined)
  assert.equal(t.note, 'Aguardando sua resposta')
  assert.match(p.messages[0].ask!.context!, /achei dois provedores/)
  publishUnfinished(p, fakeHost().host.msg)
  assert.equal(p.messages.length, 1)
})

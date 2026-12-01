import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enrichQuestion, missingParts, NO_REASON } from './ask-context.ts'
import { cardQuestion, extractQuestion, stripQuestion } from './ask-question.ts'
import type { Message, Thread } from './types.ts'

const FULL = [
  'Terminei de ler o fluxo de pagamento.',
  '',
  'CONTEXTO: Estava ligando o botão de pagar ao provedor de cobrança.',
  'PERGUNTA: Qual provedor usar?',
  'MOTIVO: Cada um cobra uma taxa diferente e a troca depois dá retrabalho.',
  'OPCOES: Stripe | *Asaas',
  'EFEITOS: aceita cartão de fora | aceita Pix com taxa menor'
].join('\n')

const thread = (extra: Partial<Thread> = {}): Thread =>
  ({ id: 't1', title: 'Pagamento', objective: 'Ligar o pagamento da loja', state: 'waiting', todos: [], steps: [], messages: [], ...extra }) as unknown as Thread

test('reads context, reason and effects; the effects move with the recommended option', () => {
  const q = extractQuestion(FULL)!
  assert.equal(q.context, 'Estava ligando o botão de pagar ao provedor de cobrança.')
  assert.equal(q.why, 'Cada um cobra uma taxa diferente e a troca depois dá retrabalho.')
  assert.deepEqual(q.options, ['Asaas', 'Stripe'])
  assert.deepEqual(q.effects, ['aceita Pix com taxa menor', 'aceita cartão de fora'])
  assert.deepEqual(missingParts(q), [])
})

test('names a missing context and a missing reason', () => {
  const noContext = extractQuestion(FULL.replace(/^CONTEXTO:.*\n/m, ''))!
  assert.deepEqual(missingParts(noContext), ['a linha CONTEXTO'])
  const noWhy = extractQuestion(FULL.replace(/^MOTIVO:.*\n/m, ''))!
  assert.deepEqual(missingParts(noWhy), ['a linha MOTIVO'])
})

test('effects that do not match the options one by one are dropped and reported', () => {
  const q = extractQuestion(FULL.replace(/^EFEITOS:.*$/m, 'EFEITOS: só um efeito'))!
  assert.equal(q.effects, undefined)
  assert.deepEqual(missingParts(q), ['a linha EFEITOS (um efeito por opção)'])
})

test('a question without options needs no effects', () => {
  const q = extractQuestion('CONTEXTO: Criando o site.\nPERGUNTA: Qual o domínio?\nMOTIVO: Vai no endereço.')!
  assert.deepEqual(missingParts(q), [])
})

test('each of several questions keeps its own reason and effects', () => {
  const q = extractQuestion(`${FULL}\nPERGUNTA: Cobrar já?\nOPCOES: sim | não`)!
  assert.equal(q.more![0].why, undefined)
  assert.equal(q.more![0].context, undefined)
  assert.deepEqual(missingParts(q), ['a linha MOTIVO da pergunta 2', 'a linha EFEITOS (um efeito por opção) da pergunta 2'])
})

test('the text shown in the chat loses the lines the card carries', () => {
  assert.equal(stripQuestion(FULL), 'Terminei de ler o fluxo de pagamento.')
  const plain = 'MOTIVO: relatado pelo cliente, sem pergunta.'
  assert.equal(stripQuestion(plain), plain)
})

test('enrichment uses the task in progress and the text before the question', () => {
  const t = thread({ todos: [{ text: 'Ler o código', status: 'completed' }, { text: 'Ligar o botão de pagar', status: 'in_progress' }] })
  const reply = 'Li o fluxo e achei **dois** provedores.\n\nPERGUNTA: Qual?\nOPCOES: a | b'
  const q = enrichQuestion(t, extractQuestion(reply)!, reply)
  assert.equal(q.context, 'Tarefa em andamento: Ligar o botão de pagar. Antes de perguntar, escreveu: Li o fluxo e achei dois provedores.')
  assert.equal(q.why, NO_REASON)
  assert.equal(q.effects, undefined)
  assert.deepEqual(q.options, ['a', 'b'])
})

test('enrichment falls back to the last steps, then to the objective', () => {
  const asked = { text: 'Qual?' }
  const stepped = enrichQuestion(thread({ steps: ['um', 'dois', 'três'] }), asked, 'PERGUNTA: Qual?')
  assert.equal(stepped.context, 'Últimos passos: dois; três')
  const bare = enrichQuestion(thread(), asked, 'PERGUNTA: Qual?')
  assert.equal(bare.context, 'Trabalhava no objetivo: Ligar o pagamento da loja')
})

test('enrichment keeps what the thread did say and fills every question', () => {
  const q = enrichQuestion(thread(), { text: 'A?', context: 'meu contexto', more: [{ text: 'B?', why: 'porque sim' }] }, '')
  assert.equal(q.context, 'meu contexto')
  assert.equal(q.why, NO_REASON)
  assert.equal(q.more![0].why, 'porque sim')
})

test('a decision found only in the summary gets the summary as what the thread wrote', () => {
  const reply = 'Preparei as duas versões da tela.\n\n1. versão A\n2. versão B\n\nRESUMO: falta você escolher a versão.'
  const q = enrichQuestion(thread(), { text: 'A thread terminou com uma decisão sua em aberto: falta você escolher a versão' }, reply)
  assert.equal(q.context, 'Antes de perguntar, escreveu: Preparei as duas versões da tela.')
  assert.equal(q.why, NO_REASON)
})

test('long context is cut', () => {
  const q = enrichQuestion(thread({ objective: 'x'.repeat(900) }), { text: 'Qual?' }, '')
  assert.ok(q.context!.length <= 400)
})

const reply = (id: string, text: string): Message => ({ id, author: 'agent', text, time: '' }) as Message

test('the card inside the thread shows the question the thread waits on, even if rewritten', () => {
  const last = reply('m1', 'PERGUNTA: crua?')
  const rewritten = { text: 'Reescrita?', why: 'x' }
  assert.deepEqual(cardQuestion(thread({ messages: [last], question: rewritten }), last), rewritten)
})

test('no card inside the thread while the question is being completed', () => {
  const last = reply('m1', 'PERGUNTA: crua?')
  assert.equal(cardQuestion(thread({ messages: [last], question: { text: 'crua?', preparing: true } }), last), undefined)
})

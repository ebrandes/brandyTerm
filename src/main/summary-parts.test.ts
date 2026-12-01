import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Thread } from '../shared/types.ts'
import { answerParts, threadSummary } from './summary-parts.ts'
import { openDecision } from './settle.ts'

const answer = [
  '- **O que mudou:** remover conta pede confirmação.',
  '- **Falta:** testar no `Windows`.',
  '- **Precisa de você:** **testar no app** e aprovar na fila.',
  'RESUMO: a remoção pede confirmação.'
].join('\n')

test('answerParts reads what is missing and what the user has to do, as plain text', () => {
  assert.deepEqual(answerParts(answer), { missing: 'testar no Windows.', needsYou: 'testar no app e aprovar na fila.' })
})

test('answerParts accepts the colon outside the bold and joins sub-items', () => {
  const text = '**Precisa de você**:\n  - aprovar na fila\n  - testar no app\n- **Próximo passo:** nada'
  assert.deepEqual(answerParts(text), { needsYou: 'aprovar na fila; testar no app' })
})

test('answerParts ignores empty values, prose and answers in the old format', () => {
  for (const text of ['- **Falta:** nada.\n- **Precisa de você:** não.', 'o que falta: pouco', '- **Pendências:** testar', '']) {
    assert.deepEqual(answerParts(text), {}, text)
  }
})

test('answerParts cuts a long value', () => {
  assert.ok(answerParts(`Falta: ${'a'.repeat(400)}`).missing!.length <= 240)
})

const thread = (over: Partial<Thread> = {}) =>
  ({ id: 't1', title: 'Contas', agent: 'claude', state: 'done', messages: [{ author: 'agent', text: answer }, { author: 'system', text: 'x' }], ...over }) as unknown as Thread

test('threadSummary carries the pendency and the user action to the card', () => {
  assert.deepEqual(threadSummary(thread(), 'ok'), {
    agent: 'claude', title: 'Contas', text: 'ok', threadId: 't1',
    pending: 'testar no Windows.', needsYou: 'testar no app e aprovar na fila.'
  })
  assert.equal(threadSummary(thread({ pending: 'o envio' }), 'ok').pending, 'o envio')
})

test('threadSummary drops an action the user already took, and anything of a failed turn', () => {
  const closed = threadSummary(thread({ askClosed: { question: 'aprovar?', label: 'Aplicação aprovada por você' } }), 'ok')
  assert.equal(closed.needsYou, undefined)
  assert.deepEqual(threadSummary(thread({ state: 'failed' }), 'caiu'), { agent: 'claude', title: 'Contas', text: 'caiu', threadId: 't1' })
})

test('an action in the app is not an open decision; a choice the user still owes is', () => {
  for (const line of ['Precisa de você: aprovar na fila.', 'PRECISA DE VOCÊ: testar no app depois de aprovar na fila', 'botão novo, testes passando; falta aprovar na fila e testar no app']) {
    assert.equal(openDecision(line), undefined, line)
  }
  assert.ok(openDecision('Precisa de você: o usuário precisa decidir o nome'))
})

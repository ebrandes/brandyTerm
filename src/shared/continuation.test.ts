import { test } from 'node:test'
import assert from 'node:assert/strict'
import { promisesContinuation } from './continuation.ts'

test('an answer that says it will go on by itself', () => {
  for (const text of [
    'A medição está rodando; quando ela acabar, continuo sozinho: rodo as verificações, meço de novo, faço o commit e coloco na fila.',
    'Escrevi o código.\n\nAssim que o build terminar, vou rodar os testes.',
    'Continuo sozinho em seguida.',
    '- **Falta:** quando a medição terminar, faço o commit.',
    'Aguardando a medição terminar.',
    'Estou esperando o resultado dos testes em segundo plano.',
    'Depois que a suíte concluir eu retomo.',
    "I'll continue when it finishes.",
    'I will check back once the build completes.',
    'Waiting for the benchmark to finish.'
  ])
    assert.equal(promisesContinuation(text), true, text)
})

test('what does not leave the agent with work to do by itself', () => {
  for (const text of [
    '**O que mudou:** a thread retoma sozinha.\nRESUMO: corrigido e testado.',
    'Quando você aprovar na fila, continuo.',
    'Se quiser, quando o build terminar eu rodo o e2e.',
    'Quando a tarefa em segundo plano terminar, o app retoma a thread.',
    'A thread dizia "quando acabar, continuo sozinho" e parava.',
    'O texto `continuo sozinho` agora é detectado.',
    '```\nAguardando a medição terminar.\n```',
    'Esperei o build terminar e ele passou.',
    'Quando terminar de ler, me avise.',
    'Não continuo sozinho: preciso do seu ok.',
    'Quando o render acabar, rodo de novo?',
    "Once you approve, I'll continue when it finishes.",
    'Falta: aguardando sua aprovação.',
    ''
  ])
    assert.equal(promisesContinuation(text), false, text)
})

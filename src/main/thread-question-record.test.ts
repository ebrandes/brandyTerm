import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliverToThread } from './thread-queue.ts'
import { project, thread } from './thread-report-fixture.ts'
import type { Message, Thread } from '../shared/types.ts'

let n = 0
const msg = (author: Message['author'], text: string, extra: Partial<Message> = {}): Message =>
  ({ id: String(++n), author, time: '', text, ...extra })

function answer(over: Partial<Thread>): string[] {
  const t = thread({ state: 'waiting', ...over })
  const prompts: string[] = []
  deliverToThread(msg, project(t), t, 'azul', [], false, (prompt) => void prompts.push(prompt))
  assert.deepEqual(prompts, ['azul'], 'the agent gets only the answer')
  assert.equal(t.question, undefined)
  return t.messages.map((m) => `${m.author}:${m.text}`)
}

test('a question that no reply carries is written in the thread before the answer', () => {
  const chat = answer({ question: { text: 'Falta sua decisão: cor' }, messages: [msg('agent', 'Feito.\nRESUMO: falta a cor.')] })
  assert.deepEqual(chat, ['agent:Feito.\nRESUMO: falta a cor.', 'system:Pergunta: Falta sua decisão: cor', 'user:azul'])
})

test('a question already in the reply is not written twice', () => {
  const chat = answer({ question: { text: 'Qual cor?' }, messages: [msg('agent', 'PERGUNTA: Qual cor?'), msg('agent', 'o plano', { plan: true })] })
  assert.deepEqual(chat, ['agent:PERGUNTA: Qual cor?', 'agent:o plano', 'user:azul'])
})

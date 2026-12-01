import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pruneAnsweredAsks } from './coordinator-asks.ts'
import { restoreProjects } from './restore.ts'
import { askMessage, awaitUser } from './settle.ts'
import { project, thread } from './thread-report-fixture.ts'
import type { Message, Project, Thread } from '../shared/types.ts'

let n = 0
const msg = (author: Message['author'], text: string, extra: Partial<Message> = {}): Message =>
  ({ id: String(++n), author, time: '', text, ...extra })

function asked(question = 'Qual cor?'): { p: Project; t: Thread } {
  const t = thread({ messages: [] })
  const p = project(t)
  awaitUser(t, { text: question })
  p.messages.push(msg('coordinator', 'Abri a thread.'), askMessage(t, { text: question }, msg))
  return { p, t }
}
const texts = (p: Project) => p.messages.map((m) => m.ask?.question ?? m.text)

test('a pending question stays in the coordinator chat', () => {
  const { p } = asked()
  const before = p.messages
  assert.equal(pruneAnsweredAsks(p), false)
  assert.equal(p.messages, before)
  assert.deepEqual(texts(p), ['Abri a thread.', 'Qual cor?'])
})

test('once the thread no longer waits on it, the card leaves the coordinator chat', () => {
  const { p, t } = asked()
  t.state = 'running'
  t.question = undefined
  assert.equal(pruneAnsweredAsks(p), true)
  assert.deepEqual(texts(p), ['Abri a thread.'])
})

test('a new question of the same thread replaces the answered one', () => {
  const { p, t } = asked()
  awaitUser(t, { text: 'Qual fonte?' })
  p.messages.push(askMessage(t, t.question!, msg))
  pruneAnsweredAsks(p)
  assert.deepEqual(texts(p), ['Abri a thread.', 'Qual fonte?'])
})

test('the same words asked again leave only the newest card', () => {
  const { p, t } = asked()
  const again = askMessage(t, t.question!, msg)
  p.messages.push(again)
  pruneAnsweredAsks(p)
  assert.equal(p.messages.length, 2)
  assert.equal(p.messages[1], again)
})

test('a card of a thread that is gone leaves too', () => {
  const { p } = asked()
  p.threads = []
  pruneAnsweredAsks(p)
  assert.deepEqual(texts(p), ['Abri a thread.'])
})

test('reopening the app does not bring back answered questions or their echo', () => {
  const { p, t } = asked()
  t.state = 'done'
  t.question = undefined
  p.messages.push(msg('system', 'Pendência da thread “T” resolvida: Aplicação aprovada por você.'), msg('system', 'Outro aviso.'))
  const loaded = JSON.parse(JSON.stringify(p)) as Project
  restoreProjects([loaded])
  assert.deepEqual(texts(loaded), ['Abri a thread.', 'Outro aviso.'])
})

test('reopening the app keeps the question still pending', () => {
  const { p } = asked()
  const loaded = JSON.parse(JSON.stringify(p)) as Project
  restoreProjects([loaded])
  assert.deepEqual(texts(loaded), ['Abri a thread.', 'Qual cor?'])
})

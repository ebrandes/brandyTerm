import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sameMessage, type MessageProps } from './message-deps.ts'
import type { Message, Project, Thread } from '../../shared/types.ts'

const t = (id: string, extra: Partial<Thread> = {}) => ({ id, state: 'running', files: [], messages: [], ...extra }) as unknown as Thread
const m = (extra: Partial<Message> = {}) => ({ id: 'm1', author: 'user', text: 'oi', time: '2026-11-26T10:00:00Z', ...extra }) as Message
const onOpenThread = (): void => {}

const base = (message: Message) => {
  const project = { id: 'p', path: '/x', messages: [message], threads: [t('a'), t('b')] } as unknown as Project
  return { m: message, project, onOpenThread } satisfies MessageProps
}
/** the same project after a push that changed thread `id` */
const touched = (p: MessageProps, id: string): MessageProps => ({
  ...p,
  project: { ...p.project, threads: p.project.threads.map((x) => (x.id === id ? { ...x } : x)) }
})

test('a plain message ignores changes in other threads', () => {
  const props = base(m())
  assert.ok(sameMessage(props, touched(props, 'a')))
})

test('the message itself, the callback and the folder matter', () => {
  const props = base(m())
  assert.ok(!sameMessage(props, { ...props, m: m({ text: 'outro' }) }))
  assert.ok(!sameMessage(props, { ...props, onOpenThread: () => {} }))
  assert.ok(!sameMessage(props, { ...props, project: { ...props.project, path: '/y' } }))
})

test('a thread chip follows only its thread', () => {
  const props = base(m({ author: 'coordinator', threads: ['a'] }))
  assert.ok(!sameMessage(props, touched(props, 'a')))
  assert.ok(sameMessage(props, touched(props, 'b')))
})

test('summaries follow the chat and the files of their thread', () => {
  const props = base(m({ author: 'coordinator', summaries: [{ threadId: 'a', agent: 'claude', title: 'x', text: 'y' }] }))
  assert.ok(sameMessage(props, touched(props, 'b')))
  const files = { ...props, project: { ...props.project, threads: [t('a', { files: [] }), props.project.threads[1]] } }
  assert.ok(!sameMessage(props, files))
  const chat = { ...props, project: { ...props.project, messages: [...props.project.messages] } }
  assert.ok(!sameMessage(props, chat))
})

test('inside a thread, a plain reply does not follow the thread', () => {
  const reply = m({ author: 'agent', text: 'feito' })
  const thread = t('a', { messages: [reply] })
  const props = { ...base(reply), thread }
  assert.ok(sameMessage(props, { ...props, thread: { ...thread, steps: [] } }))
})

test('inside a thread, a reply with a question follows the thread', () => {
  const reply = m({ author: 'agent', text: 'Qual?\nPERGUNTA: qual banco?\nOPCOES: a | b' })
  const thread = t('a', { messages: [reply] })
  const props = { ...base(reply), thread }
  assert.ok(!sameMessage(props, { ...props, thread: { ...thread, state: 'waiting' } }))
})

test('a chat message redraws when a newer one takes the plan of its thread, and only then', () => {
  const first = m({ author: 'coordinator', threads: ['a'] })
  const props = base(first)
  const alone = { ...props, project: { ...props.project, messages: [first] } }
  const other = { ...alone, project: { ...alone.project, messages: [first, m({ id: 'm2' })] } }
  assert.ok(sameMessage(alone, other))
  const again = { ...alone, project: { ...alone.project, messages: [first, m({ id: 'm3', author: 'coordinator', threads: ['a'] })] } }
  assert.ok(!sameMessage(alone, again))
})

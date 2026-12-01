import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeStream } from './claude-events.ts'
import type { AgentEvent } from './types.ts'
import type { Todo } from '../../shared/types.ts'

const use = (id: string, name: string, input: object, parent: string | null = null) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: { id: 'm' + id, content: [{ type: 'tool_use', id, name, input }] }
})
const partial = (event: object, parent: string | null = null) => ({ type: 'stream_event', parent_tool_use_id: parent, event })
const start = partial({ type: 'message_start' })
const block = (type: string) => partial({ type: 'content_block_start', content_block: { type } })
const stop = (stop_reason: string) => partial({ type: 'message_delta', delta: { stop_reason } })

function collect(messages: object[], seed?: Todo[]): AgentEvent[] {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc', seed)
  for (const m of messages) s.handle(m)
  // the call signature has its own tests (call-signature.test.ts)
  return events.filter((e) => e.kind !== 'alive').map(({ signature: _, ...e }: AgentEvent & { signature?: string }) => e as AgentEvent)
}

test('a tool call and its result carry the same id', () => {
  const events = collect([use('t1', 'Bash', { command: 'sleep 400' }), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }])
  assert.deepEqual(events, [
    { kind: 'activity', text: 'Bash sleep 400', id: 't1' },
    { kind: 'tool-end', id: 't1' }
  ])
})

test('tool_progress says which call is still running and for how long', () => {
  const events = collect([{ type: 'tool_progress', tool_use_id: 't1', tool_name: 'Bash', parent_tool_use_id: null, elapsed_time_seconds: 59 }])
  assert.deepEqual(events, [{ kind: 'progress', id: 't1', label: 'Bash', elapsed: 59 }])
})

test('task messages are only a sign of life: a background task outlives its call', () => {
  assert.deepEqual(collect([{ type: 'system', subtype: 'task_progress', tool_use_id: 't1', description: 'render' }]), [])
})

test('a Code Mode script, which never shows as a tool call, is open until the model speaks again', () => {
  const events = collect([start, stop('tool_use'), start, block('text'), stop('end_turn')])
  assert.deepEqual(events, [
    { kind: 'progress', id: 'script:1', label: 'script do Code Mode' },
    { kind: 'progress', id: 'script:1', done: true }
  ])
})

test('an announced tool call, or a subagent message, is not taken for a script', () => {
  assert.deepEqual(collect([start, block('tool_use'), stop('tool_use'), start, stop('end_turn')]), [])
  assert.deepEqual(collect([partial({ type: 'message_start' }, 'a1'), partial({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }, 'a1')]), [])
})

test('a resumed turn updates the tasks created in an earlier one', () => {
  const seed: Todo[] = [
    { text: 'roteiro', status: 'completed' },
    { text: 'render', status: 'pending' }
  ]
  const events = collect([use('1', 'TaskUpdate', { taskId: '2', status: 'in_progress' })], seed)
  assert.deepEqual(events, [{ kind: 'todos', items: [seed[0], { text: 'render', status: 'in_progress' }], stable: true }])
  assert.equal(seed[1].status, 'pending', 'the thread state is not changed in place')
})

test('an update to an unknown task does not wipe the steps on screen', () => {
  assert.deepEqual(collect([use('1', 'TaskUpdate', { taskId: '5', status: 'completed' })]), [])
})

const reopen = (input: object) => collect([use('1', 'TaskUpdate', { taskId: '1', ...input })], [{ text: 'roteiro', status: 'completed' }])
const first = (events: AgentEvent[]) => events.flatMap((e) => (e.kind === 'todos' ? [e.items[0]] : []))[0]

test('the description sent while reopening a done task is why it came back, kept short', () => {
  assert.equal(first(reopen({ status: 'in_progress', description: '  falhou na revisão ' })).why, 'falhou na revisão')
  assert.equal(first(reopen({ status: 'in_progress', description: 'x'.repeat(300) })).why?.length, 140)
  assert.equal('why' in first(reopen({ status: 'in_progress' })), false)
})

test('a description in any other update is not a reason, and closing the task drops the reason', () => {
  const events = collect([use('1', 'TaskUpdate', { taskId: '1', status: 'in_progress', description: 'o que fazer' })], [{ text: 'a', status: 'pending' }])
  assert.equal('why' in first(events), false)
  const closed = collect([use('1', 'TaskUpdate', { taskId: '1', status: 'completed' })], [{ text: 'a', status: 'in_progress', why: 'velho' }])
  assert.equal('why' in first(closed), false)
})

test('a TodoWrite step worded differently while in progress keeps its own wording as key', () => {
  const events = collect([use('1', 'TodoWrite', { todos: [{ content: 'Animar', activeForm: 'Animando', status: 'in_progress' }] })])
  assert.deepEqual(events, [{ kind: 'todos', items: [{ text: 'Animando', status: 'in_progress', key: 'Animar' }] }])
})

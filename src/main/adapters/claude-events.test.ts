import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeStream } from './claude-events.ts'
import type { AgentEvent } from './types.ts'

const call = (id: string, name: string, file_path: string) => ({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name, input: { file_path } }] } })
const result = (id: string, is_error = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } })

test('a file card is emitted only after the Write/Edit call succeeded', () => {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc')
  s.handle(call('1', 'Write', '/p/ok.md'))
  s.handle(call('2', 'Write', '/p/denied.md'))
  assert.equal(events.filter((e) => e.kind === 'file').length, 0)
  s.handle(result('1'))
  s.handle(result('2', true))
  assert.deepEqual(events.filter((e) => e.kind === 'file'), [{ kind: 'file', path: '/p/ok.md', op: 'write' }])
})

const use = (id: string, name: string, input: object, parent: string | null = null, usage?: object) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: { id: 'm' + id, usage, content: [{ type: 'tool_use', id, name, input }] }
})

function collect(...messages: object[]): AgentEvent[] {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc')
  for (const m of messages) s.handle(m)
  return events
}
const texts = (events: AgentEvent[]) => events.flatMap((e) => (e.kind === 'activity' ? [e.text] : []))
const agent = use('a1', 'Agent', { subagent_type: 'Explore', description: 'Mapear', prompt: 'p' })

test('agent calls and what their subagents run show up as named activity', () => {
  const events = collect(agent, use('2', 'Bash', { command: 'ls' }, 'a1'), use('3', 'Bash', { command: 'pwd' }))
  assert.deepEqual(texts(events), ['Agente Explore: Mapear', '↳ Explore · Bash ls', 'Bash pwd'])
})

test("a subagent's own task list does not replace the thread's steps", () => {
  const events = collect(
    use('1', 'TaskCreate', { subject: 'etapa da thread' }),
    agent,
    use('2', 'TaskCreate', { subject: 'do subagente' }, 'a1'),
    use('3', 'TaskUpdate', { taskId: '1', status: 'completed' }, 'a1'),
    use('4', 'TodoWrite', { todos: [{ content: 'outra', status: 'pending' }] }, 'a1')
  )
  assert.deepEqual(events.filter((e) => e.kind === 'todos'), [{ kind: 'todos', items: [{ text: 'etapa da thread', status: 'pending' }], stable: true }])
  assert.deepEqual(texts(events), ['Agente Explore: Mapear'])
})

test("a subagent's usage does not replace the thread's context", () => {
  const events = collect(
    use('1', 'Bash', { command: 'ls' }, null, { input_tokens: 100 }),
    use('2', 'Bash', { command: 'ls' }, 'a1', { input_tokens: 9 })
  )
  assert.deepEqual(events.filter((e) => e.kind === 'context'), [{ kind: 'context', used: 100 }])
})

// total_cost_usd adds up over the whole CLI process: a run with several results, or a kept-alive session
test('each result reports only what its own turn cost', () => {
  const events: AgentEvent[] = []
  const spent = { usd: 0 }
  const result = (total: number | undefined) => ({ type: 'result', subtype: 'success', result: 'ok', total_cost_usd: total })
  const first = claudeStream((e) => events.push(e), 'acc', [], spent)
  first.handle(result(0.25))
  first.handle(result(0.75))
  first.handle(result(0))
  claudeStream((e) => events.push(e), 'acc', [], spent).handle(result(1))
  claudeStream((e) => events.push(e), 'acc', [], spent).handle(result(undefined))
  assert.deepEqual(events.flatMap((e) => (e.kind === 'usage' ? [e.costUsd] : [])), [0.25, 0.5, 0, 0.25, undefined])
})

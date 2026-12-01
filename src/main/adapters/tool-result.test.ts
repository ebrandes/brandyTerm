import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeStream } from './claude-events.ts'
import { codexItem } from './codex-events.ts'
import type { AgentEvent } from './types.ts'

const resultsOf = (events: AgentEvent[]) => events.flatMap((e) => (e.kind === 'tool-end' ? [e.result] : []))

test('claude: a tool result becomes a digest that follows content and error flag, never the content', () => {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc')
  for (const [content, is_error] of [['frame=1 segredo', false], ['frame=1 segredo', false], ['frame=2 segredo', false], ['frame=1 segredo', true]])
    s.handle({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content, is_error }] } })
  const [a, b, c, d] = resultsOf(events)
  assert.equal(a, b)
  assert.notEqual(a, c)
  assert.notEqual(a, d)
  assert.match(a!, /^[0-9a-f]{40}$/)
})

test('codex: a command carries a signature of the whole command and a digest of what it printed', () => {
  const events: AgentEvent[] = []
  const emit = (e: AgentEvent) => void events.push(e)
  const long = 'x'.repeat(200)
  for (const [id, command] of [['a', long + '1'], ['b', long + '2']]) codexItem('item.started', { id, type: 'command_execution', command }, emit)
  const [a, b] = events.flatMap((e) => (e.kind === 'activity' ? [e.signature] : []))
  assert.ok(a && b && a !== b)
  const end = (aggregated_output: string, exit_code: number) =>
    codexItem('item.completed', { id: 'a', type: 'command_execution', aggregated_output, exit_code, status: 'completed' }, emit)
  end('1', 0)
  end('1', 0)
  end('2', 0)
  end('1', 1)
  const [r1, r2, r3, r4] = resultsOf(events)
  assert.equal(r1, r2)
  assert.notEqual(r1, r3)
  assert.notEqual(r1, r4)
})

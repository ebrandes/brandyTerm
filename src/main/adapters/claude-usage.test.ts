import assert from 'node:assert/strict'
import { test } from 'node:test'
import { claudeStream } from './claude-events.ts'
import type { AgentEvent } from './types.ts'

const use = (id: string, name: string, input: object, parent: string | null = null) => ({
  type: 'assistant',
  parent_tool_use_id: parent,
  message: { id: 'm' + id, content: [{ type: 'tool_use', id, name, input }] }
})
function uses(...messages: object[]): AgentEvent[] {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc')
  for (const m of messages) s.handle(m)
  return events.filter((e) => e.kind === 'use')
}

test('a skill call reports the skill and the plugin it came from', () => {
  assert.deepEqual(uses(use('1', 'Skill', { skill: 'superpowers:systematic-debugging' })), [
    { kind: 'use', use: { kind: 'skill', name: 'systematic-debugging' }, id: '1' },
    { kind: 'use', use: { kind: 'plugin', name: 'superpowers' }, id: '1' }
  ])
})

test('a connector call only lights the badge here: the hub counts it', () => {
  assert.deepEqual(uses(use('2', 'mcp__brandy__call_connector', { name: 'Google Ads', tool: 'x' })), [
    { kind: 'use', use: { kind: 'mcp', name: 'Google Ads' }, id: '2', liveOnly: true }
  ])
})

test("a subagent's MCP call counts for the thread; ordinary and gateway tools do not", () => {
  const agent = use('a1', 'Agent', { subagent_type: 'Explore', description: 'd', prompt: 'p' })
  assert.deepEqual(uses(agent, use('3', 'mcp__linear__list', {}, 'a1'), use('4', 'Bash', { command: 'ls' }), use('5', 'mcp__brandy__app_status', {})), [
    { kind: 'use', use: { kind: 'mcp', name: 'linear' }, id: '3' }
  ])
})

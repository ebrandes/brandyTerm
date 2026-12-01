import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codexItem } from './codex-events.ts'
import type { AgentEvent } from './types.ts'

function run(type: string, item: object): AgentEvent[] {
  const events: AgentEvent[] = []
  // the signature is the watchdog's (call-signature.test.ts); these cases are about the line and the badge
  codexItem(type, item, (e) => events.push(e.kind === 'activity' ? { kind: e.kind, text: e.text, id: e.id } : e))
  return events
}
const call = (server: string, tool: string, args: object = {}) => ({ id: 'i1', type: 'mcp_tool_call', server, tool, arguments: args })

test('a connector call shows which connector, and lights a badge the hub counts', () => {
  assert.deepEqual(run('item.started', call('brandy', 'call_connector', { name: 'Google Ads', tool: 'list_campaigns' })), [
    { kind: 'activity', text: 'MCP Google Ads · list_campaigns', id: 'i1' },
    { kind: 'use', use: { kind: 'mcp', name: 'Google Ads' }, id: 'i1', liveOnly: true },
  ])
})

test("a call to another MCP server counts under its name; the gateway's own tools use nothing", () => {
  assert.deepEqual(run('item.started', call('linear', 'list_issues'))[1], { kind: 'use', use: { kind: 'mcp', name: 'linear' }, id: 'i1' })
  assert.deepEqual(run('item.started', call('brandy', 'list_connectors')), [{ kind: 'activity', text: 'MCP brandy · list_connectors', id: 'i1' }])
})

test('the end of a call closes it once, without a second use', () => {
  assert.deepEqual(run('item.completed', call('linear', 'list_issues')), [{ kind: 'tool-end', id: 'i1' }])
})

test('commands and the final message keep their meaning', () => {
  assert.deepEqual(run('item.started', { id: 'c', type: 'command_execution', command: 'ls' }), [{ kind: 'activity', text: '$ ls', id: 'c' }])
  assert.equal(codexItem('item.completed', { type: 'agent_message', text: 'pronto' }, () => {}), 'pronto')
})

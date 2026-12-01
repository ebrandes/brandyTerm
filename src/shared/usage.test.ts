import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bumpUsage, usageChips, usageLabel, usageOf, usageSummary } from './usage.ts'

test('a plugin skill counts as the skill and as its plugin', () => {
  assert.deepEqual(usageOf('Skill', { skill: 'superpowers:systematic-debugging' }), [
    { kind: 'skill', name: 'systematic-debugging' },
    { kind: 'plugin', name: 'superpowers' },
  ])
})

test('a skill without a plugin, and the wrappers BrandyTerm builds itself, count only the skill', () => {
  for (const skill of ['graphify', 'pessoal:graphify', 'projeto-1a2b3c4d:graphify'])
    assert.deepEqual(usageOf('Skill', { skill }), [{ kind: 'skill', name: 'graphify' }])
  assert.deepEqual(usageOf('Skill', {}), [])
})

test('a connector call is an MCP use of the connector', () => {
  assert.deepEqual(usageOf('mcp__brandy__call_connector', { name: ' Google Ads ', tool: 'x' }), [{ kind: 'mcp', name: 'Google Ads' }])
  assert.deepEqual(usageOf('mcp__brandy__call_connector', {}), [])
})

test('any other MCP server counts under its name', () => {
  assert.deepEqual(usageOf('mcp__resend__send-email', {}), [{ kind: 'mcp', name: 'resend' }])
})

test("the gateway's own tools and ordinary tools are not uses", () => {
  for (const name of ['mcp__brandy__list_connectors', 'mcp__brandy__connector_tools', 'mcp__brandy__app_status', 'mcp__brandy__queue_apply', 'mcp__brandy__browser_open', 'Bash', 'Read', 'REPL'])
    assert.deepEqual(usageOf(name, { name: 'x' }), [])
})

test('a very long name from the model is cut', () => {
  assert.equal(usageOf('mcp__brandy__call_connector', { name: 'a'.repeat(300) })[0].name.length, 60)
})

test('bumpUsage counts by kind and name, ignoring case, without touching the input', () => {
  const a = bumpUsage(undefined, { kind: 'mcp', name: 'Google Ads' })
  const b = bumpUsage(a, { kind: 'mcp', name: 'google ads' })
  const c = bumpUsage(b, { kind: 'skill', name: 'Google Ads' })
  assert.deepEqual(a, [{ kind: 'mcp', name: 'Google Ads', count: 1 }])
  assert.deepEqual(c, [{ kind: 'mcp', name: 'Google Ads', count: 2 }, { kind: 'skill', name: 'Google Ads', count: 1 }])
})

test('labels and the history summary, most used first', () => {
  assert.equal(usageLabel({ kind: 'mcp', name: 'Google Ads' }), 'MCP Google Ads')
  assert.equal(usageLabel({ kind: 'plugin', name: 'superpowers' }), 'plugin superpowers')
  assert.equal(
    usageSummary([{ kind: 'skill', name: 'systematic-debugging', count: 1 }, { kind: 'mcp', name: 'Google Ads', count: 12 }]),
    'MCP Google Ads ×12 · skill systematic-debugging ×1',
  )
  assert.equal(usageSummary(undefined), '')
})

test('chips: what is running comes first, as "usando", with its count; the rest is summed up', () => {
  const used = [
    { kind: 'skill' as const, name: 'tdd', count: 1 },
    { kind: 'mcp' as const, name: 'Google Ads', count: 12 },
    { kind: 'plugin' as const, name: 'superpowers', count: 3 }
  ]
  const r = usageChips(used, [{ kind: 'skill', name: 'TDD' }, { kind: 'mcp', name: 'resend' }], 3)
  assert.deepEqual(r.chips.map((c) => [c.text, c.live]), [
    ['usando skill tdd', true], ['usando MCP resend', true], ['MCP Google Ads ×12', false]
  ])
  assert.deepEqual(r.rest, ['plugin superpowers ×3'])
  assert.equal(new Set(r.chips.map((c) => c.key)).size, 3)
})

test('chips: nothing used shows nothing, and no limit keeps all', () => {
  assert.deepEqual(usageChips(undefined, undefined), { chips: [], rest: [] })
  assert.equal(usageChips([{ kind: 'mcp', name: 'a', count: 2 }], undefined).chips[0].text, 'MCP a ×2')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { subagents, toolLabel } from './claude-subagents.ts'

const plain = (name: string, input: Record<string, unknown> | undefined) => `${name} ${input?.command ?? ''}`.trim()

test('agent calls are named by type and description, under either tool name', () => {
  assert.equal(toolLabel('Agent', { subagent_type: 'Explore', description: 'Mapear adaptadores' }, plain), 'Agente Explore: Mapear adaptadores')
  assert.equal(toolLabel('Task', { description: 'Revisar' }, plain), 'Agente: Revisar')
  assert.equal(toolLabel('Agent', undefined, plain), 'Agente')
})

test('a REPL script shows its description; other tools keep their usual line', () => {
  assert.equal(toolLabel('REPL', { description: 'Rodar testes', code: 'x' }, plain), 'REPL: Rodar testes')
  assert.equal(toolLabel('REPL', { code: 'x' }, plain), 'REPL')
  assert.equal(toolLabel('Bash', { command: 'ls' }, plain), 'Bash ls')
})

test('a label is one line and no longer than an activity line', () => {
  const label = toolLabel('REPL', { description: 'a\n' + 'b'.repeat(300) }, plain)
  assert.equal(label.length, 140)
  assert.ok(!label.includes('\n'))
})

test('the prefix says which agent an event came from', () => {
  const s = subagents()
  s.use({ id: 't1', name: 'Agent', input: { subagent_type: 'Explore', description: 'Mapear' } })
  s.use({ id: 't2', name: 'Task', input: { description: 'Revisar' } })
  s.use({ id: 't3', name: 'Bash', input: { command: 'ls' } })
  assert.equal(s.prefix('t1'), '↳ Explore · ')
  assert.equal(s.prefix('t2'), '↳ Revisar · ')
  assert.equal(s.prefix('t3'), '↳ ')
  assert.equal(s.prefix(undefined), '')
})

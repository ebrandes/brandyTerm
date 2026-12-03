import test from 'node:test'
import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { AGY_DEFAULT_MODEL, agyArgs, agyInput, agySettings } from './antigravity-args.ts'

const value = (args: string[], flag: string) => args[args.indexOf(flag) + 1]

test('every run uses the validated read-only configuration', () => {
  const args = agyArgs({})
  assert.equal(value(args, '--mode'), 'plan')
  assert.ok(args.includes('--sandbox'))
  assert.equal(value(args, '--output-format'), 'stream-json')
  assert.equal(value(args, '--input-format'), 'stream-json')
  assert.equal(value(args, '--print-timeout'), '0')
  for (const f of ['--dangerously-skip-permissions', '--effort', '--add-dir', '-p', '--conversation']) assert.ok(!args.includes(f), f)
})

test('the model defaults to the orchestrator and a session is resumed', () => {
  assert.equal(AGY_DEFAULT_MODEL, 'gemini-pro-orchestrator-neon')
  assert.equal(value(agyArgs({}), '--model'), AGY_DEFAULT_MODEL)
  const args = agyArgs({ model: 'gemini-4-neon-low', sessionId: 'abc' })
  assert.equal(value(args, '--model'), 'gemini-4-neon-low')
  assert.equal(value(args, '--conversation'), 'abc')
})

test('settings clear the global allow list and deny writes, commands, network and Vivo', () => {
  const s = JSON.parse(value(agyArgs({}), '--settings'))
  assert.deepEqual(s.permissions.allow, [])
  for (const rule of ['write_file(*)', 'command(*)', 'unsandboxed(*)', 'mcp(*)', 'execute_url(*)', 'read_url(*)']) {
    assert.ok(s.permissions.deny.includes(rule), rule)
  }
  assert.ok(s.permissions.deny.includes(`read_file(${join(homedir(), 'notas', 'Vivo')})`))
  assert.deepEqual(agySettings('/h').permissions.deny[0], `read_file(${join('/h', 'notas', 'Vivo')})`)
})

test('the prompt is one NDJSON line on stdin', () => {
  const line = agyInput('a\nb')
  assert.equal(line.indexOf('\n'), line.length - 1)
  assert.deepEqual(JSON.parse(line), { event: 'user', message: { content: 'a\nb' } })
})

test('a Gemini 4 Neon pick runs by its full id, without an effort flag', () => {
  const args = agyArgs({ model: 'gemini-4-neon-xhigh' })
  assert.equal(value(args, '--model'), 'gemini-4-neon-xhigh')
  assert.ok(!args.includes('--effort'))
})

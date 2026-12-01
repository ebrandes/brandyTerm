import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeStream } from './claude-events.ts'
import { applyThreadEvent } from '../thread-events.ts'
import { runProgressOf } from '../run-tools.ts'
import type { Project, Thread } from '../../shared/types.ts'

/** repeats counted after the thread gets one Claude tool call per input */
function repeats(name: string, inputs: object[]): number {
  const t = { todos: [], steps: [], note: '' } as unknown as Thread
  const s = claudeStream((e) => void applyThreadEvent({ path: null } as unknown as Project, t, e), 'acc')
  inputs.forEach((input, i) => s.handle({ type: 'assistant', parent_tool_use_id: null, message: { id: 'm' + i, content: [{ type: 'tool_use', id: 't' + i, name, input }] } }))
  return runProgressOf(t).repeats
}

test('different edits to the same file are not the same action', () => {
  const inputs = [1, 2, 3, 4, 5, 6].map((n) => ({ file_path: 'a.ts', old_string: 'x' + n, new_string: 'y' }))
  assert.equal(repeats('Edit', inputs), 1)
})

test('the very same call again and again counts as repetition', () => {
  assert.equal(repeats('Read', Array.from({ length: 6 }, () => ({ file_path: 'a.ts' }))), 6)
})

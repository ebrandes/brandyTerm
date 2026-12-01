import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildHandoff } from './thread-handoff.ts'
import type { Thread, Todo } from '../shared/types.ts'

const task = (text: string, status: Todo['status']): Todo => ({ text, status })
const thread = (over: Partial<Thread>) => ({ todos: [], ...over }) as unknown as Thread

test('carries the tasks with their state, the changed files and how to resume', () => {
  const text = buildHandoff(thread({
    tasks: [task('ler o código', 'completed'), task('varrer temporários', 'in_progress'), task('testar', 'pending')],
    files: [{ path: 'src/a.ts', op: 'edit', at: '1' }, { path: 'src/b.ts', op: 'write', at: '2' }]
  }))
  assert.match(text, /\[feita\] ler o código/)
  assert.match(text, /\[em andamento\] varrer temporários/)
  assert.match(text, /\[a fazer\] testar/)
  assert.ok(text.includes('src/a.ts') && text.includes('src/b.ts'))
  assert.match(text, /git status/)
  assert.match(text, /não refaça/)
})

test('falls back to the todos, and stays short with many tasks and long paths', () => {
  assert.match(buildHandoff(thread({ todos: [task('só um', 'pending')] })), /só um/)
  const text = buildHandoff(thread({
    tasks: Array.from({ length: 60 }, (_, i) => task(`tarefa ${i} ${'x'.repeat(200)}`, i < 40 ? 'completed' : 'pending')),
    files: Array.from({ length: 80 }, (_, i) => ({ path: `src/pasta/${'y'.repeat(80)}/f${i}.ts`, op: 'edit' as const, at: String(i).padStart(3, '0') }))
  }))
  assert.ok(text.length <= 1500, String(text.length))
  assert.match(text, /f79\.ts/)
  assert.match(text, /tarefa 40 /)
  assert.match(text, /git status/)
})

test('a new session that ran out before listing tasks keeps the earlier handoff', () => {
  const earlier = buildHandoff(thread({ tasks: [task('varrer temporários', 'in_progress')] }))
  assert.equal(buildHandoff(thread({ handoff: earlier })), earlier)
})

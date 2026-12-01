import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contextFailure, contextFailText } from './context-fail.ts'
import { THREAD_AUTOCOMPACT, threadAutocompact, threadContextUse } from './context-limit.ts'

const THRASH =
  'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row. A file being read or a tool output is likely too large for the context window. Try reading in smaller chunks, or use /clear to start fresh.'
/** the text inside the installed codex binary */
const CODEX = "Codex ran out of room in the model's context window. Start a new thread or clear earlier history before retrying."

test('recognizes the context failures of Claude and Codex, and nothing else', () => {
  assert.equal(contextFailure(THRASH), 'thrash')
  assert.equal(contextFailure('Prompt is too long'), 'overflow')
  assert.equal(contextFailure(CODEX), 'overflow')
  assert.equal(contextFailure('context_length_exceeded'), 'overflow')
  for (const other of ['cancelado', 'claude saiu com código 1', 'limite', '', undefined]) assert.equal(contextFailure(other), undefined)
})

test('the text is in Portuguese and a second time in a row asks to split the work', () => {
  const first = contextFailText('thrash', false)
  assert.match(first.note, /^Contexto esgotado/)
  assert.match(first.what, /resumir/)
  assert.match(first.next, /Continuar em sessão nova/)
  assert.doesNotMatch(first.next, /menores/)
  assert.match(contextFailText('thrash', true).next, /threads menores/)
  assert.match(contextFailText('overflow', false).note, /^Contexto esgotado/)
})

test('threads compact later than before, within the window and the CLI minimum', () => {
  assert.equal(THREAD_AUTOCOMPACT, 160_000)
  assert.equal(threadAutocompact(), 160_000)
  assert.equal(threadAutocompact(1_000_000), 160_000)
  assert.equal(threadAutocompact(200_000), 160_000)
  assert.equal(threadAutocompact(150_000), 120_000)
  assert.equal(threadAutocompact(50_000), 100_000)
})

test('the thread chip measures against the point where the agent compacts', () => {
  assert.deepEqual(threadContextUse({ used: 80_000, limit: 1_000_000 }), { used: 80_000, limit: 160_000 })
  assert.deepEqual(threadContextUse({ used: 80_000, limit: 90_000 }), { used: 80_000, limit: 90_000 })
})

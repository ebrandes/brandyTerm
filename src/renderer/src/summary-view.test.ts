import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summaryLines } from './summary-view.ts'
import type { Summary } from '../../shared/types.ts'

const summary: Summary = { agent: 'claude', title: 'T', text: 'pronto' }

test('a summary saved before these fields shows only its text', () => {
  assert.deepEqual(summaryLines(summary), [])
})

test('what is missing and what the user has to do each get a line', () => {
  assert.deepEqual(summaryLines({ ...summary, pending: 'testar no Windows', needsYou: 'aprovar na fila' }), [
    { kind: 'needs-you', label: 'Precisa de você', text: 'aprovar na fila' },
    { kind: 'pending', label: 'Falta', text: 'testar no Windows' }
  ])
})

test('the same words are not shown twice', () => {
  assert.deepEqual(summaryLines({ ...summary, pending: 'Testar no app.', needsYou: 'testar no app' }).map((l) => l.kind), ['needs-you'])
})

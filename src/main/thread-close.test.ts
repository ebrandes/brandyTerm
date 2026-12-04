import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyClosings } from './thread-close.ts'
import type { Thread } from '../shared/types.ts'

const th = (title: string, extra: Partial<Thread> = {}) =>
  ({ id: title, title, state: 'done', pending: 'falta conferir', messages: [], ...extra }) as unknown as Thread
const ans = (threadTitle: string, text: string) => ({ threadTitle, text })

test('close resolves a done thread with pending', () => {
  const t = th('Revisar vozes', { kept: 'antigo' })
  const notes = applyClosings([t], { close: [ans('Revisar vozes', 'conferir o volume')], keep: [] })
  assert.deepEqual(notes, [])
  assert.equal(t.resolved, true)
  assert.equal(t.pending, undefined)
  assert.equal(t.review, 'conferir o volume')
  assert.equal(t.kept, undefined)
  assert.equal(t.note, 'Fechada pelo coordenador')
})

test('close with empty text keeps the existing review', () => {
  const t = th('Revisar vozes', { review: 'já havia' })
  applyClosings([t], { close: [ans('Revisar vozes', '  ')], keep: [] })
  assert.equal(t.review, 'já havia')
  assert.equal(t.resolved, true)
})

test('keep leaves pending and records the reason', () => {
  const t = th('Escolher provedor')
  applyClosings([t], { close: [], keep: [ans('Escolher provedor', 'precisa de decisão')] })
  assert.equal(t.pending, 'falta conferir')
  assert.equal(t.kept, 'precisa de decisão')
  assert.equal(t.resolved, undefined)
})

test('a thread not mentioned is unchanged', () => {
  const a = th('Primeira thread'), b = th('Segunda thread')
  applyClosings([a, b], { close: [ans('Primeira thread', 'ok')], keep: [] })
  assert.equal(b.pending, 'falta conferir')
  assert.equal(b.resolved, undefined)
  assert.equal(b.note, undefined)
})

test('an unknown title yields a note', () => {
  const t = th('Revisar vozes')
  const notes = applyClosings([t], { close: [ans('Título inexistente aqui', 'x')], keep: [] })
  assert.equal(notes.length, 1)
  assert.equal(t.resolved, undefined)
})

test('waiting, pending-less and retired threads are never closed', () => {
  const w = th('Thread esperando', { state: 'waiting' })
  const n = th('Thread sem pendencia', { pending: undefined })
  const r = th('Thread aposentada', { retired: { reason: 'discarded', at: 'x' } })
  const notes = applyClosings([w, n, r], { close: [ans('Thread esperando', 'x'), ans('Thread sem pendencia', 'x'), ans('Thread aposentada', 'x')], keep: [] })
  assert.deepEqual(notes, [])
  assert.equal(w.resolved, undefined)
  assert.equal(w.pending, 'falta conferir')
  assert.equal(n.resolved, undefined)
  assert.equal(r.resolved, undefined)
})

test('a title of a thread that ran again since the synthesis is skipped silently', () => {
  const again = th('Revisar vozes'), other = th('Outra thread aqui')
  const notes = applyClosings([again, other], { close: [ans('Revisar vozes', 'ok')], keep: [ans('Outra thread aqui', 'motivo')] }, [other])
  assert.deepEqual(notes, [])
  assert.equal(again.resolved, undefined)
  assert.equal(again.pending, 'falta conferir')
  assert.equal(other.kept, 'motivo')
})

test('a title of an ineligible thread of the group gives no note; one matching nothing does', () => {
  const resolved = th('Já resolvida', { resolved: true, pending: undefined }), waiting = th('Esperando você', { state: 'waiting' })
  const t = th('Revisar vozes')
  const silent = applyClosings([resolved, waiting, t], { close: [ans('Já resolvida', 'x'), ans('Esperando você', 'y'), ans('Revisar vozes', 'ok'), ans('Revisar vozes', 'de novo')], keep: [] })
  assert.deepEqual(silent, [])
  assert.equal(t.review, 'ok')
  const loud = applyClosings([t], { close: [ans('Título inexistente aqui', 'x')], keep: [] })
  assert.equal(loud.length, 1)
})

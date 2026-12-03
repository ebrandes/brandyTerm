import test from 'node:test'
import assert from 'node:assert/strict'
import { applyEffects, approvalsFor, asksForApply, OPEN_DECISION, queueCard } from './apply-pending.ts'
import type { ApplyItem } from './apply-queue.ts'

const item = (extra: Partial<ApplyItem> = {}): ApplyItem => ({
  id: 'a', projectId: 'p', threadId: 't1', title: 'Um', worktree: '/w', branch: 'b', base: 'x', head: 'y',
  files: ['src/main/a.ts'], status: 'approval', createdAt: 'c', ...extra
})
const auto = { question: `${OPEN_DECISION}aguarda sua aprovação na fila para entrar no app` }

test('a pendency about the approval matches the thread\'s items that wait for it', () => {
  const items = [item(), item({ id: 'b' })]
  assert.deepEqual(approvalsFor(items, 'p', 't1', auto).map((i) => i.id), ['a', 'b'])
})

test('items of another thread, another project or not waiting for approval do not match', () => {
  const items = [item({ threadId: 't2' }), item({ projectId: 'q' }), item({ status: 'pending' }), item({ threadId: undefined })]
  assert.deepEqual(approvalsFor(items, 'p', 't1', auto), [])
})

test('a deferred item still matches', () => {
  assert.equal(approvalsFor([item({ deferredAt: 'now' })], 'p', 't1', auto).length, 1)
})

test('an explicit question must name the approval and the queue', () => {
  assert.equal(asksForApply({ question: 'Pode aprovar a aplicação na fila?' }), true)
  assert.equal(asksForApply({ question: 'Aprova no painel para reiniciar o app?' }), true)
  assert.equal(asksForApply({ question: 'Você aprova o texto do aplicativo?' }), false)
  assert.equal(asksForApply({ question: 'Qual cor usar na fila?' }), false)
})

test('an unrelated open decision gets no queue buttons', () => {
  assert.equal(asksForApply({ question: `${OPEN_DECISION}aguardando sua escolha de cor` }), false)
})

test('a card with several questions is answered by text only', () => {
  assert.equal(asksForApply({ ...auto, more: [{ text: 'Outra?' }] }), false)
})

test('queueCard: an item deferred keeps the card\'s buttons but hides the defer one', () => {
  assert.deepEqual(queueCard(item()), { deferred: false })
  assert.deepEqual(queueCard(item({ deferredAt: 'now' })), { deferred: true })
})

test('each button of a waiting request says what it does', () => {
  const effects = applyEffects(item())
  assert.deepEqual(effects.map((e) => e.label), ['Aprovar', 'Descartar', 'Deixar para depois'])
  assert.match(effects[0].effect, /reinicia o app/)
  assert.doesNotMatch(applyEffects(item({ files: ['docs/a.md'] }))[0].effect, /reinicia/)
  assert.deepEqual(applyEffects(item({ deferredAt: 'd' })).map((e) => e.label), ['Aprovar', 'Descartar'])
})

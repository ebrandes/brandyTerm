import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Attachment, Project, Thread } from '../shared/types.ts'
import { enqueueMessage, holdAll } from './message-queue.ts'
import { cancelMessage, editMessage, resendMessage, type QueueHost } from './queue-actions.ts'

const file: Attachment = { id: 'a1', name: 'foto.png', path: '/tmp/foto.png', size: 1, mime: 'image/png' } as Attachment

function rig() {
  const t = { id: 't1' } as Thread
  const p = { id: 'p1', threads: [t] } as unknown as Project
  const sent: unknown[][] = []
  let touched = 0
  const host: QueueHost = {
    state: { projects: [p], agents: [] },
    installed: () => new Map(),
    sendToThread: (_p, id, text, atts, raw) => sent.push(['thread', id, text, atts, raw]),
    sendToCoordinator: (_p, text, atts) => sent.push(['coordinator', text, atts]),
    touch: () => touched++
  }
  return { t, p, host, sent, touched: () => touched }
}

test('cancelar tira a mensagem da fila da thread e do coordenador', () => {
  const { t, p, host, touched } = rig()
  const a = enqueueMessage(t, { text: 'a' })
  const b = enqueueMessage(p, { text: 'b' })
  cancelMessage(host, { projectId: 'p1', threadId: 't1', id: a.id })
  cancelMessage(host, { projectId: 'p1', id: b.id })
  assert.equal(t.queued, undefined)
  assert.equal(p.queued, undefined)
  assert.equal(touched(), 2)
})

test('um id de thread desconhecido não mexe na fila do coordenador', () => {
  const { p, host } = rig()
  const b = enqueueMessage(p, { text: 'b' })
  cancelMessage(host, { projectId: 'p1', threadId: 'sumiu', id: b.id })
  assert.equal(p.queued?.length, 1)
})

test('editar troca o texto antes da entrega', () => {
  const { t, host } = rig()
  const a = enqueueMessage(t, { text: 'a' })
  editMessage(host, { projectId: 'p1', threadId: 't1', id: a.id, text: 'novo' })
  assert.equal(t.queued?.[0].text, 'novo')
})

test('reenviar tira a mensagem não enviada e usa o envio normal, com anexos', () => {
  const { t, p, host, sent } = rig()
  const a = enqueueMessage(t, { text: '/x', attachments: [file], raw: true })
  const b = enqueueMessage(p, { text: 'b' })
  holdAll(t)
  holdAll(p)
  resendMessage(host, { projectId: 'p1', threadId: 't1', id: a.id })
  resendMessage(host, { projectId: 'p1', id: b.id })
  assert.deepEqual(sent, [['thread', 't1', '/x', [file], true], ['coordinator', 'b', []]])
  assert.equal(t.queued, undefined)
  assert.equal(p.queued, undefined)
})

test('reenviar ignora o que ainda está na fila (sai sozinho) e o clique repetido', () => {
  const { t, host, sent } = rig()
  const a = enqueueMessage(t, { text: 'a' })
  resendMessage(host, { projectId: 'p1', threadId: 't1', id: a.id })
  assert.equal(sent.length, 0)
  holdAll(t)
  resendMessage(host, { projectId: 'p1', threadId: 't1', id: a.id })
  resendMessage(host, { projectId: 'p1', threadId: 't1', id: a.id })
  assert.equal(sent.length, 1)
})

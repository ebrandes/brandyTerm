import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Preset } from '../../../shared/connectors.ts'
import { authLabel, loginAfterAdd, notInstalled } from './catalog.ts'

const p = (id: string, auth: Preset['auth']): Preset => ({ id, name: id, description: '', transport: 'http', url: 'https://x', auth })
const all = [p('a', { kind: 'oauth' }), p('b', { kind: 'none' }), p('c', { kind: 'cli', command: ['gcloud', 'auth', 'login'] })]

test('the catalog drops presets already installed and keeps order', () => {
  assert.deepEqual(notInstalled(all, [{ preset: 'b' }, { preset: undefined }]).map((x) => x.id), ['a', 'c'])
  assert.deepEqual(notInstalled(all, []).map((x) => x.id), ['a', 'b', 'c'])
  assert.equal(notInstalled(all, all.map((x) => ({ preset: x.id }))).length, 0)
})

test('each row says how it logs in', () => {
  assert.equal(authLabel(all[0]), 'Login no navegador')
  assert.equal(authLabel(all[1]), 'Sem login')
  assert.equal(authLabel(all[2]), 'Login pelo gcloud CLI')
  assert.equal(authLabel(p('t', { kind: 'token', fields: [] })), 'Pede um token')
})

test('Conectar logs in right away, except a token (card) or no auth (nothing)', () => {
  assert.deepEqual(loginAfterAdd('x', { auth: { kind: 'oauth' } }), { id: 'x', values: {} })
  assert.deepEqual(loginAfterAdd('x', { auth: { kind: 'cli', command: ['railway', 'login'] } }), { id: 'x', values: {} })
  assert.deepEqual(loginAfterAdd('x', { auth: { kind: 'token', fields: [] } }), { id: 'x' })
  assert.equal(loginAfterAdd('x', { auth: { kind: 'none' } }), undefined)
})

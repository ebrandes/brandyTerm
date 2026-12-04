import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyPasted, copyJson, shownJson } from './settings-json.ts'
import type { AppSettings } from '../../shared/types.ts'

test('o JSON mostrado só tem preferências: sem segredos, caminhos nem estado', () => {
  const settings = {
    theme: 'papel', codeMode: false,
    lastProjectId: 'p-secreto', lastSeen: { 'p-secreto': '2026-11-27' },
    remote: { enabled: true, port: 4545 }, skillsLibrary: '/Users/ana/kit', token: 'sk-123'
  } as AppSettings
  const text = shownJson(settings)
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), [
    'allowAllThreads', 'codeMode', 'conciseOutput', 'idleCompact', 'idleCompactMinTokens', 'idleCompactMinutes', 'keepAwake', 'memoryReservePct', 'notifications', 'theme', 'threadManager', 'version'
  ])
  for (const secret of ['p-secreto', '4545', '/Users/', 'sk-123']) assert.ok(!text.includes(secret), secret)
})

test('sem preferências carregadas não há JSON para mostrar', () => {
  assert.equal(shownJson(undefined), '')
})

test('copiar leva exatamente o texto mostrado e confirma', async () => {
  const copied: string[] = []
  const note = await copyJson('{ "version": 1 }\n', async (t) => void copied.push(t))
  assert.deepEqual(copied, ['{ "version": 1 }\n'])
  assert.deepEqual(note, { text: 'JSON copiado.', failed: false })
})

test('falha da área de transferência vira aviso, sem estourar', async () => {
  const note = await copyJson('{}', async () => { throw new Error('negado') })
  assert.equal(note.failed, true)
  assert.match(note.text, /negado/)
})

test('aplicar o colado avisa o que entrou e o que foi ignorado, e limpa a caixa', async () => {
  const sent: string[] = []
  const r = await applyPasted('{ "theme": "papel" }', async (t) => {
    sent.push(t)
    return { ok: true, applied: ['theme'], ignored: ['foo'], invalid: [] }
  })
  assert.deepEqual(sent, ['{ "theme": "papel" }'])
  assert.deepEqual(r, { note: { text: 'Aplicadas: 1. Ignoradas (desconhecidas): foo.', failed: false }, clear: true })
})

test('erro mantém o texto colado para a pessoa corrigir', async () => {
  const r = await applyPasted('{', async () => ({ ok: false, applied: [], ignored: [], invalid: [], error: 'Não é um JSON válido' }))
  assert.deepEqual(r, { note: { text: 'Não é um JSON válido', failed: true }, clear: false })
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importSummary, platformTexts } from './settings-labels.ts'

test('o Mac fala em MacBook, Ajustes do Sistema, Finder e na pasta dele', () => {
  const t = platformTexts('darwin')
  assert.match(t.keepAwake, /MacBook/)
  assert.match(t.notifications, /Ajustes do Sistema/)
  assert.equal(t.settingsPath, '~/Library/Application Support/brandyterm/settings.json')
})

test('o Windows não fala em Mac', () => {
  const t = platformTexts('win32')
  assert.doesNotMatch(Object.values(t).join(' '), /Mac|Finder|Ajustes do Sistema|Library/)
  assert.match(t.notifications, /Não incomodar/)
  assert.equal(t.settingsPath, '%APPDATA%\\brandyterm\\settings.json')
})

test('o resumo da importação diz o que entrou e o que ficou de fora', () => {
  const r = { ok: true, applied: ['theme', 'codeMode'], ignored: ['foo'], invalid: ['keepAwake'] }
  assert.equal(importSummary(r), 'Aplicadas: 2. Ignoradas (desconhecidas): foo. Com valor inválido: keepAwake.')
  assert.equal(importSummary({ ok: true, applied: [], ignored: [], invalid: [] }), 'Aplicadas: 0.')
})

test('erro aparece como veio; janela fechada não diz nada', () => {
  assert.equal(importSummary({ ok: false, applied: [], ignored: [], invalid: [], error: 'quebrado' }), 'quebrado')
  assert.equal(importSummary({ ok: false, applied: [], ignored: [], invalid: [] }), '')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { projectView } from './view.ts'

const base = { list: null, itens: [], installed: [], libSkills: new Set<string>(), fallbackOn: new Set<string>(), platform: process.platform }

test('the panel is told the library is downloading', () => {
  assert.equal(projectView({ ...base, aviso: 'Baixando biblioteca…', baixando: true }).baixando, true)
  assert.equal('baixando' in projectView(base), false)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { SECTIONS, isSection } from './drawer-sections.ts'

test('SECTIONS segue a ordem e os rótulos do mockup', () => {
  assert.deepEqual(SECTIONS.map((s) => s.id), ['agentes', 'conectores', 'skills', 'plugins', 'ferramentas', 'fila', 'arquivados', 'remoto', 'conta'])
  assert.deepEqual(
    SECTIONS.map((s) => s.label),
    ['Agentes', 'Conectores', 'Skills', 'Plugins', 'Ferramentas', 'Fila de aplicar', 'Arquivados', 'Acesso remoto', 'Conta e uso']
  )
})

test('só as cinco primeiras têm atalho Alt+CmdOrCtrl+1…5', () => {
  assert.deepEqual(SECTIONS.map((s) => s.accel), ['Alt+CmdOrCtrl+1', 'Alt+CmdOrCtrl+2', 'Alt+CmdOrCtrl+3', 'Alt+CmdOrCtrl+4', 'Alt+CmdOrCtrl+5', undefined, undefined, undefined, undefined])
})

test('grupos: Catálogo, Trabalho, Sistema', () => {
  assert.deepEqual(SECTIONS.map((s) => s.group), ['Catálogo', 'Catálogo', 'Catálogo', 'Catálogo', 'Catálogo', 'Trabalho', 'Trabalho', 'Sistema', 'Sistema'])
})

test('isSection', () => {
  assert.equal(isSection('fila'), true)
  assert.equal(isSection('browser'), false)
  assert.equal(isSection(undefined), false)
})

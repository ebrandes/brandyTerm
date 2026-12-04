import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { MenuItemConstructorOptions as Item } from 'electron'
import { menuTemplate } from './app-menu.ts'
import type { MenuCommand } from '../shared/menu-command.ts'

const build = (mac: boolean, dev = false) => {
  const sent: MenuCommand[] = []
  return { sent, tpl: menuTemplate({ mac, dev, send: (c) => sent.push(c) }) }
}
const sub = (t: Item[], label: string): Item[] => (t.find((m) => m.label === label)?.submenu ?? []) as Item[]
const flat = (t: Item[]): Item[] => t.flatMap((m) => [m, ...flat((m.submenu ?? []) as Item[])])

test('Conectores tem Alt+CmdOrCtrl+2 e pede a seção', () => {
  const { tpl, sent } = build(true)
  const it = flat(tpl).find((m) => m.label === 'Conectores')
  assert.equal(it?.accelerator, 'Alt+CmdOrCtrl+2')
  ;(it?.click as () => void)()
  assert.deepEqual(sent, [{ open: 'conectores' }])
})

test('Editar tem paste e Ver tem as nove seções', () => {
  const { tpl } = build(true)
  assert.ok(sub(tpl, 'Editar').some((m) => m.role === 'paste'))
  assert.equal(sub(tpl, 'Ver').filter((m) => (m.label ?? '') && m.click && m.accelerator !== 'CmdOrCtrl+B').length, 9)
})

test('Ctrl/Cmd+B alterna o menu', () => {
  const { tpl, sent } = build(false)
  const it = flat(tpl).find((m) => m.accelerator === 'CmdOrCtrl+B')
  ;(it?.click as () => void)()
  assert.deepEqual(sent, [{ toggle: true }])
})

test('toggleDevTools só em dev', () => {
  assert.ok(!flat(build(true, false).tpl).some((m) => m.role === 'toggleDevTools'))
  assert.ok(flat(build(true, true).tpl).some((m) => m.role === 'toggleDevTools'))
})

test('sem mac o primeiro menu é Arquivo e Configurações fica nele', () => {
  const { tpl, sent } = build(false)
  assert.equal(tpl[0].label, 'Arquivo')
  const it = sub(tpl, 'Arquivo').find((m) => m.accelerator === 'CmdOrCtrl+,')
  ;(it?.click as () => void)()
  assert.deepEqual(sent, [{ settings: true }])
})

test('no mac o primeiro menu é BrandyTerm, com Configurações', () => {
  const { tpl } = build(true)
  assert.equal(tpl[0].label, 'BrandyTerm')
  assert.ok(sub(tpl, 'BrandyTerm').some((m) => m.accelerator === 'CmdOrCtrl+,'))
  assert.ok(sub(tpl, 'Janela').some((m) => m.role === 'front'))
})

test('Arquivo: Abrir pasta e Chat geral', () => {
  const { tpl, sent } = build(true)
  const file = sub(tpl, 'Arquivo')
  ;(file.find((m) => m.accelerator === 'CmdOrCtrl+O')?.click as () => void)()
  ;(file.find((m) => m.label === 'Chat geral')?.click as () => void)()
  assert.deepEqual(sent, [{ openFolder: true }, { general: true }])
})

test('Ctrl+B só aparece fora do mac: o terminal fica com a tecla', () => {
  const toggle = (mac: boolean) => flat(build(mac).tpl).find((m) => m.accelerator === 'CmdOrCtrl+B')
  assert.equal(toggle(false)?.registerAccelerator, false)
  assert.notEqual(toggle(true)?.registerAccelerator, false)
})

test('itens de papel têm rótulo em pt-BR', () => {
  for (const mac of [true, false]) {
    const roles = flat(build(mac, true).tpl).filter((m) => m.role)
    assert.ok(roles.length > 10)
    for (const m of roles) assert.ok(m.label, `${m.role} sem rótulo`)
  }
  assert.equal(flat(build(true).tpl).find((m) => m.role === 'zoomIn')?.label, 'Aumentar')
})

test('fora do mac as seções não têm atalho (Ctrl+Alt é AltGr), mas seguem clicáveis', () => {
  const { tpl, sent } = build(false)
  const items = flat(tpl).filter((m) => m.label === 'Conectores' || m.label === 'Agentes')
  assert.equal(items.length, 2)
  for (const m of items) assert.equal(m.accelerator, undefined)
  assert.ok(!flat(tpl).some((m) => String(m.accelerator ?? '').startsWith('Alt+')))
  ;(items[0].click as () => void)()
  assert.equal(sent.length, 1)
})

test('Colar sem formatação só no mac: fora dele Ctrl+Shift+V já cola no terminal', () => {
  assert.ok(flat(build(true).tpl).some((m) => m.role === 'pasteAndMatchStyle'))
  assert.ok(!flat(build(false).tpl).some((m) => m.role === 'pasteAndMatchStyle'))
})

test('Abrir pasta mostra Ctrl+O mas só registra o atalho no mac', () => {
  const open = (mac: boolean) => sub(build(mac).tpl, 'Arquivo').find((m) => m.label === 'Abrir pasta…')
  assert.equal(open(false)?.accelerator, 'CmdOrCtrl+O')
  assert.equal(open(false)?.registerAccelerator, false)
  assert.notEqual(open(true)?.registerAccelerator, false)
})

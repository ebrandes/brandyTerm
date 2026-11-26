import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadWindowTheme, saveWindowTheme } from './window-theme.ts'
import { ruleOf } from './rpc/channels.ts'

const withDir = (run: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-theme-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('arquivo ausente, corrompido ou com id desconhecido abre no Brandy', () => {
  withDir((dir) => {
    const file = join(dir, 'window-theme.json')
    assert.equal(loadWindowTheme(file).id, 'brandy')
    for (const content of ['{lixo', 'null', '{"theme":"neon"}']) {
      writeFileSync(file, content)
      assert.equal(loadWindowTheme(file).id, 'brandy', content)
    }
  })
})

test('o tema salvo volta com as cores da janela', () => {
  withDir((dir) => {
    const file = join(dir, 'window-theme.json')
    assert.equal(saveWindowTheme(file, 'papel').id, 'papel')
    assert.equal(loadWindowTheme(file).id, 'papel')
    assert.equal(loadWindowTheme(file).window.background, '#f7f2e9')
  })
})

test('valor inválido é gravado como Brandy', () => {
  withDir((dir) => {
    const file = join(dir, 'window-theme.json')
    assert.equal(saveWindowTheme(file, 123).id, 'brandy')
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { theme: 'brandy' })
  })
})

test('falha ao gravar não derruba o app', () => {
  withDir((dir) => {
    const file = join(dir, 'nao-existe', 'window-theme.json')
    assert.equal(saveWindowTheme(file, 'claro').id, 'claro')
  })
})

test('uma máquina remota não muda o tema da janela', () => {
  assert.equal(ruleOf('window:set-theme'), 'deny')
})

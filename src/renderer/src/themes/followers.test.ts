import { test } from 'node:test'
import assert from 'node:assert/strict'
import { THEMES, type ThemeId } from '../../../shared/themes.ts'
import { readThemeCss } from './read-theme-css.ts'
import { terminalTheme } from './terminal-theme.ts'
import { mermaidConfig } from './mermaid-config.ts'

const css = readThemeCss()
const reader = (id: ThemeId) => (name: string) => css[id].get(name) ?? ''

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
const TERM_KEYS = ['background', 'foreground', 'cursor', 'selectionBackground', ...ANSI, ...ANSI.map((c) => 'bright' + c[0].toUpperCase() + c.slice(1))]

test('o terminal recebe fundo, texto, cursor, seleção e as 16 cores nos 7 temas', () => {
  for (const { id } of THEMES) {
    const theme = terminalTheme(reader(id)) as Record<string, string>
    for (const key of TERM_KEYS) assert.ok(theme[key], `${id}: ${key}`)
  }
})

test('o terminal do Brandy mantém as cores de antes', () => {
  const t = terminalTheme(reader('brandy'))
  assert.deepEqual([t.background, t.foreground, t.cursor], ['#0c0c10', '#dcdce6', '#8b7cf6'])
})

test('diagramas continuam estritos em todos os temas', () => {
  for (const { id } of THEMES) {
    const c = mermaidConfig(id, reader(id))
    assert.deepEqual([c.startOnLoad, c.securityLevel, c.suppressErrorRendering, c.fontFamily], [false, 'strict', true, 'inherit'], id)
  }
})

test('o diagrama do Brandy é o tema dark, sem variáveis próprias', () => {
  const c = mermaidConfig('brandy', reader('brandy'))
  assert.equal(c.theme, 'dark')
  assert.equal(c.themeVariables, undefined)
})

test('os outros temas colorem o diagrama com as próprias cores', () => {
  for (const { id, light } of THEMES.filter((t) => t.id !== 'brandy')) {
    const c = mermaidConfig(id, reader(id))
    assert.equal(c.theme, 'base', id)
    const v = c.themeVariables!
    assert.deepEqual(
      [v.background, v.primaryTextColor, v.lineColor, v.primaryBorderColor, v.darkMode],
      [reader(id)('--card'), reader(id)('--text'), reader(id)('--muted'), reader(id)('--accent'), !light],
      id,
    )
  }
})

test('o fundo dos rótulos das setas é o do cartão, onde o diagrama fica', () => {
  for (const { id } of THEMES.filter((t) => t.id !== 'brandy')) {
    assert.equal(mermaidConfig(id, reader(id)).themeVariables!.edgeLabelBackground, reader(id)('--card'), id)
  }
})

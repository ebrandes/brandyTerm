import assert from 'node:assert/strict'
import { test } from 'node:test'
import { THEMES, themeOf } from '../../../shared/themes.ts'
import type { ThemeId } from '../../../shared/themes.ts'
import { readThemeCss } from './read-theme-css.ts'

const css = readThemeCss()

const KEYS = ['bg', 'side', 'card', 'line', 'text', 'muted', 'accent', 'green', 'yellow', 'red', 'term-bg', 'term-fg']
const APPROVED: Record<ThemeId, string> = {
  brandy: '#121216 #0e0e12 #1a1a21 #26262f #ececf2 #8d8d9c #8b7cf6 #4cc38a #e9b949 #ef6a6a #0c0c10 #dcdce6',
  'meia-noite': '#0f1626 #0b101d #172036 #25304a #e4ebfa #8d9bbb #4cb8e8 #52c99a #e6bd55 #f07178 #090e19 #d3def5',
  conhaque: '#1a1310 #140e0c #241b16 #372a22 #f3e9df #ab978a #e39a4f #8fbf72 #e8c25a #ee7560 #110c0a #eadccd',
  grafite: '#161616 #101010 #202020 #363636 #f5f5f5 #a8a8a8 #3ecf8e #5bd67a #f2c94c #ff6b6b #0a0a0a #ebebeb',
  papel: '#f7f2e9 #eee7da #fffcf5 #ddd3c2 #2e2720 #756a5c #a4561f #39743a #8a6400 #b23a2e #fbf7ee #332b23',
  claro: '#ffffff #f3f3f7 #fafafc #dfdfe7 #1c1c24 #62626f #5f4bd8 #1f7a4d #8a6100 #c0343a #fbfbfd #22222c',
}
const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
  .flatMap((c) => [`ansi-${c}`, `ansi-bright-${c}`])

const channel = (v: number): number => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}
const value = (id: ThemeId, name: string): string => {
  const v = css[id].get(`--${name}`)
  assert.ok(v, `${id} sem --${name}`)
  return v
}

test('os 6 temas definem as mesmas variáveis', () => {
  const names = [...css.brandy.keys()].sort()
  for (const t of THEMES) assert.deepEqual([...css[t.id].keys()].sort(), names, t.id)
})

test('cores aprovadas', () => {
  for (const [id, row] of Object.entries(APPROVED) as [ThemeId, string][]) {
    row.split(' ').forEach((hex, i) => assert.equal(value(id, KEYS[i]!), hex, `${id} --${KEYS[i]}`))
  }
})

test('contraste', () => {
  for (const t of THEMES) {
    for (const fg of ['text', 'muted']) for (const bg of ['bg', 'card']) {
      assert.ok(contrast(value(t.id, fg), value(t.id, bg)) >= 4.5, `${t.id} --${fg} sobre --${bg}`)
    }
    if (t.id === 'brandy') assert.equal(value(t.id, 'on-accent'), '#ffffff')
    else assert.ok(contrast(value(t.id, 'on-accent'), value(t.id, 'accent')) >= 4.5, `${t.id} --on-accent`)
    if (t.light) for (const name of ANSI) {
      assert.ok(contrast(value(t.id, name), value(t.id, 'term-bg')) >= 3, `${t.id} --${name}`)
    }
  }
})

test('catálogo', () => {
  for (const unknown of ['x', null, {}]) assert.equal(themeOf(unknown).id, 'brandy')
  assert.deepEqual(THEMES.map((t) => t.id), Object.keys(APPROVED))
  for (const t of THEMES) {
    assert.equal(themeOf(t.id), t)
    assert.equal(css[t.id].get('color-scheme'), t.light ? 'light' : 'dark', t.id)
  }
})

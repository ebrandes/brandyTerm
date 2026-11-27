import assert from 'node:assert/strict'
import { test } from 'node:test'
import { themeOf } from '../../../shared/themes.ts'
import { contrast, luminance, over, rgb, type Rgb } from './color-math.ts'
import { readThemeCss } from './read-theme-css.ts'

const css = readThemeCss()
const value = (name: string, id: 'brandy' | 'brandy-flat' = 'brandy-flat'): string => {
  const v = css[id].get(`--${name}`)
  assert.ok(v, `${id} sem --${name}`)
  return v
}
const color = (name: string): Rgb => rgb(value(name))

const SURFACES = ['bg', 'side', 'panel', 'card', 'card-hi']
const TEXT = [
  'text', 'muted', 'faint', 'text-soft', 'text-dim', 'accent', 'amber', 'green', 'yellow', 'red',
  'claude', 'codex', 'antigravity', 'orange-text', 'warn', 'red-text', 'red-soft',
]
const CODE = [
  'code-text', 'code-dim', 'diff-text', 'md-text', 'md-h3', 'md-marker', 'md-strong', 'md-em',
  'md-link', 'md-link-hover', 'md-code', 'md-quote', 'hl-keyword', 'hl-string', 'hl-number',
  'hl-comment', 'hl-title', 'hl-attr', 'hl-meta',
]
const ANSI = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
  .flatMap((c) => [`ansi-${c}`, `ansi-bright-${c}`])

const check = (fg: string, bg: Rgb, where: string): void => {
  const ratio = contrast(color(fg), bg)
  assert.ok(ratio >= 4.5, `--${fg} sobre ${where}: ${ratio.toFixed(2)}`)
}

test('Brandy Flat: todo texto passa no AA sobre todas as superfícies', () => {
  for (const bg of SURFACES) for (const fg of TEXT) check(fg, color(bg), bg)
  for (const bg of ['code-bg', 'code-head-bg', 'card', 'md-th-bg']) for (const fg of CODE) check(fg, color(bg), bg)
  // o preto do terminal é cor de fundo nos programas; as outras são texto
  for (const fg of ['term-fg', 'ansi-bright-black', ...ANSI]) check(fg, color('term-bg'), 'term-bg')
  check('on-accent', color('accent'), 'accent')
  check('on-danger', color('danger-bg'), 'danger-bg')
  check('on-danger', color('danger-hover'), 'danger-hover')
  check('on-toast', color('toast-bg'), 'toast-bg')
})

test('Brandy Flat: AA nos itens selecionados, chips e linhas de diff', () => {
  for (const soft of ['accent', 'amber']) {
    const [r, g, b, alpha] = value(`${soft}-soft`).match(/[\d.]+/g)!.map(Number)
    for (const bg of SURFACES) {
      const tinted = over([r!, g!, b!], alpha!, color(bg))
      for (const fg of ['text', 'text-soft', 'muted', 'faint', 'accent', 'amber']) check(fg, tinted, `${soft}-soft em ${bg}`)
    }
  }
  // chip de status e linhas +/− do diff: a cor sobre 13–16% dela mesma
  for (const tone of ['accent', 'amber', 'green', 'yellow', 'red']) {
    for (const bg of ['panel', 'card', 'card-hi', 'code-bg']) {
      const tinted = over(color(tone), 0.13, color(bg))
      check(tone, tinted, `13% de ${tone} em ${bg}`)
      check('diff-text', tinted, `13% de ${tone} em ${bg}`)
    }
  }
})

test('Brandy Flat: um pouco mais claro que o Brandy, ainda escuro e sem sombra', () => {
  for (const bg of [...SURFACES, 'term-bg', 'code-bg']) {
    assert.ok(luminance(color(bg)) > luminance(rgb(value(bg, 'brandy'))), `--${bg}`)
    assert.ok(luminance(color(bg)) < 0.05, `--${bg} ainda é escuro`)
  }
  assert.equal(value('shadow'), 'transparent')
  assert.equal(themeOf('brandy-flat').light, false)
})

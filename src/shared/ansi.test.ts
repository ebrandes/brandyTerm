import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ansiLines, clipAnsi, keepColors, stripAnsi } from './ansi.ts'

const E = '\u001b'

test('keepColors drops cursor moves and titles, keeps colors; stripAnsi drops everything', () => {
  const raw = `${E}]0;title\u0007${E}[2K${E}[32mok${E}[0m${E}[?25h`
  assert.equal(keepColors(raw), `${E}[32mok${E}[0m`)
  assert.equal(stripAnsi(raw), 'ok')
})

test('clipAnsi counts only visible characters and never splits a code', () => {
  assert.equal(stripAnsi(clipAnsi(`${E}[31mabc${E}[0mdef`, 4)), 'abcd')
  assert.equal(clipAnsi(`ab${E}[31mcd`, 3), `ab${E}[31mc`)
  assert.equal(clipAnsi('abc', 10), 'abc')
})

test('ansiLines maps the 16 colors, carries them across lines and ignores colors without a token', () => {
  const [a, b] = ansiLines([`x ${E}[1;32mgreen`, `still${E}[0m plain`])
  assert.deepEqual(a, [{ text: 'x ' }, { text: 'green', bold: true, fg: 2 }])
  assert.deepEqual(b.map((s) => [s.text, s.fg]), [['still', 2], [' plain', undefined]])
  const [c] = ansiLines([`${E}[38;2;1;2;3mrgb${E}[38;5;9mred${E}[38;5;200mfar${E}[91;44mbg`])
  assert.deepEqual(c.map((s) => [s.fg, s.bg]), [[undefined, undefined], [9, undefined], [undefined, undefined], [9, 4]])
})

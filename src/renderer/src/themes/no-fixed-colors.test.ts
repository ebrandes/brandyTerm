// Cor escrita direto no código não troca com o tema: tudo passa pelas variáveis.
// Exceção pontual: comentário "cor fixa: motivo" na mesma linha.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const BRAND_OR_DRAWING = ['PresetIcon.tsx', 'ImageMarkup.tsx']
// A Task 4 faz o terminal ler as variáveis e remove esta linha.
const PENDING = ['terminals.ts']

const LITERAL = String.raw`#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(`
const IN_CSS = new RegExp(String.raw`${LITERAL}|:[^;]*\b(white|black)\b(?!-)`)
const IN_CODE = new RegExp(LITERAL)

test('nenhuma cor fixa fora dos arquivos de tema', () => {
  const offenders: string[] = []
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const path = file.replaceAll('\\', '/')
    const name = path.split('/').pop()!
    const css = name.endsWith('.css')
    if (!css && !/\.tsx?$/.test(name)) continue
    if (path.startsWith('themes/') || /\.test\.tsx?$/.test(name)) continue
    if (BRAND_OR_DRAWING.includes(name) || PENDING.includes(path)) continue
    readFileSync(root + path, 'utf8').split('\n').forEach((line, i) => {
      if ((css ? IN_CSS : IN_CODE).test(line) && !line.includes('cor fixa:')) offenders.push(`${path}:${i + 1}`)
    })
  }
  assert.deepEqual(offenders, [])
})

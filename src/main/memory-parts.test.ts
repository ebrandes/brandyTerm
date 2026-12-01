import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RECENT_KEEP, memoryForThread, stableMemory, terms, trimRecent, volatileMemory } from './memory-parts.ts'

const MEMORY = `# Memória do projeto

## Projeto
- Electron + React

## Decisões
- UI limpa

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts
- Tema: shared/themes.ts

## Pendências
- Testar a fila no Windows
- README: falta o GIF

## Recente
${Array.from({ length: 12 }, (_, i) => `- pedido ${i + 1}`).join('\n')}
`

test('stable memory has Projeto, Decisões and Mapa; volatile has Pendências and Recente', () => {
  const stable = stableMemory(MEMORY)
  const volatile = volatileMemory(MEMORY)
  for (const h of ['## Projeto', '## Decisões', '## Mapa']) assert.ok(stable.includes(h) && !volatile.includes(h), h)
  for (const h of ['## Pendências', '## Recente']) assert.ok(volatile.includes(h) && !stable.includes(h), h)
})

test('a section the app does not know stays with the coordinator, in the stable part', () => {
  assert.match(stableMemory(MEMORY + '\n## Glossário\n- rota\n'), /## Glossário\n- rota/)
})

test('a thread always gets Projeto and Decisões, and never Recente', () => {
  const out = memoryForThread(MEMORY, 'trocar um ícone')
  assert.match(out, /- Electron \+ React/)
  assert.match(out, /- UI limpa/)
  assert.doesNotMatch(out, /pedido \d|## Recente|## Mapa|## Pendências/)
})

test('Mapa and Pendências lines come only when they share a term with the objective', () => {
  const queue = memoryForThread(MEMORY, 'Corrigir a fila de apply (apply-queue)')
  assert.match(queue, /## Mapa\n- Fila: shared\/apply-queue\.ts/)
  assert.match(queue, /Testar a fila no Windows/)
  assert.doesNotMatch(queue, /themes\.ts|GIF/)
  const theme = memoryForThread(MEMORY, 'Mudar as cores do tema')
  assert.match(theme, /themes\.ts/)
  assert.doesNotMatch(theme, /apply-queue/)
})

test('generic words match nothing', () => {
  const generic = 'rodar os testes dos arquivos na thread do projeto, direto na main, em shared e docs'
  assert.deepEqual([...terms(generic)], [])
  assert.doesNotMatch(memoryForThread(MEMORY, generic), /## Mapa|## Pendências/)
})

test('terms ignore case, accents and plurals, and keep path pieces', () => {
  const t = terms('Revisão das FILAS em `main/thread-report.ts`')
  for (const w of ['revisao', 'fila', 'thread-report', 'report']) assert.ok(t.has(w), w)
})

test(`trimRecent keeps only the last ${RECENT_KEEP} entries of Recente and nothing else changes`, () => {
  const out = trimRecent(MEMORY)
  assert.equal(RECENT_KEEP, 8)
  assert.doesNotMatch(out, /- pedido 4\n/)
  assert.match(out, /## Recente\n- pedido 5\n/)
  assert.match(out, /- pedido 12/)
  assert.equal(out.split('## Recente')[0], MEMORY.split('## Recente')[0])
  assert.equal(trimRecent(out), out)
})

test('trimRecent keeps what follows Recente and the continuation lines of an entry', () => {
  const text = '## Recente\n<!-- dica -->\n- a\n  resto de a\n- b\n  resto de b\n\n## Mapa\n- m\n'
  assert.equal(trimRecent(text, 1), '## Recente\n<!-- dica -->\n- b\n  resto de b\n\n## Mapa\n- m\n')
})

test('empty and sectionless memory do not break', () => {
  for (const fn of [stableMemory, volatileMemory, trimRecent]) assert.equal(fn(''), '')
  assert.equal(memoryForThread('', 'qualquer'), '')
  assert.equal(stableMemory('anotação solta'), 'anotação solta')
  assert.equal(volatileMemory('anotação solta'), '')
  assert.equal(memoryForThread('anotação solta', 'qualquer'), 'anotação solta')
})

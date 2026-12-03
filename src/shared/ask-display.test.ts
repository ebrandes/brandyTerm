import { test } from 'node:test'
import assert from 'node:assert/strict'
import { askHeadline, shortObjective, shownContext, shownWhy } from './ask-display.ts'
import { NO_REASON } from './ask-context.ts'
import { OPEN_DECISION } from './apply-pending.ts'

const SCREEN =
  'Problema: no BrandyTerm (Electron + React/TS) o usuário não consegue cancelar uma execução em andamento pelo campo de mensagem, como no Claude Code. Pedido: enquanto o coordenador/chat ou a thread em andamento…'

test('the objective becomes one whole plain sentence', () => {
  const said = 'No BrandyTerm o usuário não consegue cancelar uma execução em andamento pelo campo de mensagem, como no Claude Code.'
  assert.equal(shortObjective(SCREEN), said)
  assert.equal(shortObjective(said), said)
})

test('a long objective is cut between words', () => {
  const short = shortObjective('Objetivo:\n  Tarefa: ' + 'palavra '.repeat(60))
  assert.ok(short.length <= 140, String(short.length))
  assert.match(short, /^Palavra .*palavra…$/)
  assert.equal(shortObjective(short), short)
  assert.equal(shortObjective('  '), '')
})

test('the headline loses the app prefix and nothing else', () => {
  assert.equal(askHeadline(OPEN_DECISION + 'aguarda sua aprovação'), 'Aguarda sua aprovação')
  assert.equal(askHeadline('Qual cor?'), 'Qual cor?')
})

test('filler saved in old cards is not shown', () => {
  assert.equal(shownWhy(NO_REASON), undefined)
  assert.equal(shownWhy('  '), undefined)
  assert.equal(shownWhy('Muda a taxa.'), 'Muda a taxa.')
  assert.equal(shownContext('Últimos passos: Bash ls; mcp__brandy__queue_apply'), undefined)
  assert.equal(shownContext('Trabalhava no objetivo: x'), undefined)
  assert.equal(shownContext('Últimos passos: Bash ls. Antes de perguntar, escreveu: pronto.'), 'Antes de perguntar, escreveu: pronto.')
  assert.equal(shownContext('Estava ligando o botão.'), 'Estava ligando o botão.')
  assert.equal(shownContext(undefined), undefined)
})

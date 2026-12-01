import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ASK_RULE, ASK_SYSTEM } from './ask-rule.ts'
import { extractQuestion } from './coordinator.ts'
import { missingParts } from '../shared/ask-context.ts'

test('the rule asks for context, reason and the effect of each option, in plain words', () => {
  for (const line of ['"CONTEXTO: ', '"PERGUNTA: <pergunta curta>"', '"MOTIVO: ', '"OPCOES: *a | b | c"', '"EFEITOS: ']) assert.ok(ASK_RULE.includes(line), line)
  assert.match(ASK_RULE, /quem não acompanhou o seu trabalho[\s\S]*sem jargão interno/)
  assert.match(ASK_RULE, /Depois das perguntas, pare\./)
  assert.ok(ASK_SYSTEM.includes(ASK_RULE))
})

test('a reply written as the rule says has nothing missing, and the starred effect follows its option', () => {
  const q = extractQuestion(
    'CONTEXTO: eu ajustava o login.\nPERGUNTA: Qual banco?\nMOTIVO: os dados mudam de formato.\nOPCOES: SQLite | *Postgres\nEFEITOS: roda só neste computador | precisa de um servidor'
  )!
  assert.deepEqual(missingParts(q), [])
  assert.deepEqual([q.options, q.effects], [['Postgres', 'SQLite'], ['precisa de um servidor', 'roda só neste computador']])
})

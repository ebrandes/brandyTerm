import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyChoice, choiceLabel, choiceOfThread, effortsOf, familiesOf, pickOf, sameChoice } from './model-choice.ts'
import { MODEL_FAMILIES, parseModelPrefix, prefixOf } from './model-prefix.ts'

test('each agent offers only its own families and efforts', () => {
  assert.deepEqual(familiesOf('claude').map((f) => f.family), ['fable', 'opus', 'sonnet', 'haiku'])
  assert.deepEqual(familiesOf('codex').map((f) => f.family), ['codex'])
  assert.deepEqual(familiesOf('antigravity').map((f) => f.family), ['neon'])
  assert.deepEqual(effortsOf('codex'), ['low', 'medium', 'high', 'xhigh', 'max'])
  assert.deepEqual(effortsOf('neon'), ['low', 'medium', 'high', 'xhigh'])
  assert.deepEqual(effortsOf('foo'), [])
})

test('every choice the selector can make is a prefix the parser reads back the same', () => {
  for (const f of MODEL_FAMILIES) {
    for (const effort of f.efforts) {
      const pick = pickOf(f.family, effort)!
      const r = parseModelPrefix(`${prefixOf(pick)}oi`)
      assert.deepEqual(r, { kind: 'pick', pick, text: 'oi' })
    }
  }
})

test('an effort the family does not take falls to the closest one it takes', () => {
  assert.equal(pickOf('neon', 'max')!.effort, 'xhigh')
  assert.equal(pickOf('foo', 'high'), undefined)
})

test('the choice is written as the prefix, and never over a command or a typed shortcut', () => {
  const pick = pickOf('fable', 'high')
  assert.equal(applyChoice('faz x', pick, false), '!fable-high faz x')
  assert.equal(applyChoice('faz x', undefined, false), 'faz x')
  for (const text of ['/skills', '!!', '!plano faz', '!opus faz', '!codex-low faz', '  /compact']) assert.equal(applyChoice(text, pick, false), text)
  assert.equal(applyChoice('', pick, true), '!fable-high ')
  assert.equal(applyChoice('', pick, false), '')
})

test('a thread shows the choice it runs with, when it is one of the list', () => {
  assert.deepEqual(choiceOfThread({ agent: 'claude', model: 'opus', effort: 'low' }), pickOf('opus', 'low'))
  assert.deepEqual(choiceOfThread({ agent: 'codex', effort: 'max' }), pickOf('codex', 'max'))
  assert.deepEqual(choiceOfThread({ agent: 'antigravity', model: 'gemini-4-neon-high', effort: 'high' }), pickOf('neon', 'high'))
  // the effort that runs is the one inside the id
  assert.equal(choiceOfThread({ agent: 'antigravity', model: 'gemini-4-neon-low', effort: 'high' })!.effort, 'low')
  assert.equal(choiceOfThread({ agent: 'antigravity', effort: 'low' }), undefined)
  assert.equal(choiceOfThread({ agent: 'claude', model: 'claude-old-1', effort: 'low' }), undefined)
  assert.ok(sameChoice(pickOf('opus', 'low'), pickOf('opus', 'low')))
  assert.ok(!sameChoice(pickOf('opus', 'low'), pickOf('opus', 'high')))
  assert.ok(!sameChoice(pickOf('opus', 'low'), undefined))
})

test('the chip says what is chosen, and when only the threads take it', () => {
  assert.equal(choiceLabel(undefined, 'claude'), 'Automático')
  assert.equal(choiceLabel(pickOf('fable', 'high'), 'claude'), 'Fable 5.2 · alto')
  assert.equal(choiceLabel(pickOf('codex', 'high'), 'claude'), 'threads: Codex · alto')
  assert.equal(choiceLabel(pickOf('neon', 'low')), 'Gemini 4 Neon · baixo')
})

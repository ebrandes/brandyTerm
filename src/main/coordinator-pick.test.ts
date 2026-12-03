import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prefixProblem, readBatch } from './coordinator-pick.ts'
import type { AgentId } from '../shared/types.ts'

const both = new Map<AgentId, string[]>([['claude', []], ['codex', []]])

test('the prefix leaves the stored text and the request, and marks the bubble', () => {
  const b = readBatch([{ text: '!fable-high liste os testes' }], 'claude')
  assert.deepEqual(b.said, [{ text: 'liste os testes', model: { label: 'Fable 5.2', effort: 'high' } }])
  assert.equal(b.pick?.id, 'claude-fable-5-2')
  assert.equal(b.route.kind, 'pick')
  assert.equal(b.asked, 'liste os testes')
})

test('a pick of another agent than the coordinator is marked as for the threads only', () => {
  assert.deepEqual(readBatch([{ text: '!codex-high x' }], 'claude').said[0].model, { label: 'Codex', effort: 'high', threadsOnly: true })
})

test('queued messages go out together: the later prefix wins and every marked bubble shows it', () => {
  const b = readBatch([{ text: '!opus-low um' }, { text: 'dois' }, { text: '!fable-max três' }], 'claude')
  assert.equal(b.pick?.family, 'fable')
  assert.deepEqual(b.said.map((s) => [s.text, s.model?.label]), [['um', 'Fable 5.2'], ['dois', undefined], ['três', 'Fable 5.2']])
  assert.doesNotMatch(b.asked, /!/)
})

test('without a prefix the older shortcuts work as before and the bubble keeps the text', () => {
  const b = readBatch([{ text: '!opus faz' }], 'claude')
  assert.deepEqual([b.said, b.route, b.asked, b.pick], [[{ text: '!opus faz' }], { kind: 'model', model: 'opus', text: 'faz' }, 'faz', undefined])
})

test('a prefix with only files asks about the attachments', () => {
  const b = readBatch([{ text: '!opus-low' }], 'claude')
  assert.deepEqual([b.said[0].text, b.asked], ['', '(veja os anexos)'])
})

test('what stops a message before it is sent', () => {
  assert.equal(prefixProblem('oi', false, both), undefined)
  assert.equal(prefixProblem('!codex-low x', false, both), undefined)
  assert.match(prefixProblem('!foo-high x', false, both)!, /desconhecido/)
  assert.match(prefixProblem('!codex-low x', false, new Map([['claude', []]]))!, /Codex não está instalado/)
})

test('neon never coordinates: it is for the threads, and needs Antigravity installed', () => {
  for (const coordinator of ['claude', 'codex'] as AgentId[]) {
    assert.deepEqual(readBatch([{ text: '!neon-high x' }], coordinator).said[0].model, { label: 'Gemini 4 Neon', effort: 'high', threadsOnly: true })
  }
  assert.match(prefixProblem('!neon-high x', false, both)!, /Antigravity não está instalado/)
  assert.equal(prefixProblem('!neon-high x', false, new Map<AgentId, string[]>([['antigravity', []]])), undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offeredPick, sendProblem, supportedPicks, unlistedPrefix, whyNot, withPicks } from './model-support.ts'
import type { AgentId, AgentInfo } from './types.ts'

const agent = (id: AgentId, over: Partial<AgentInfo> = {}): AgentInfo => ({ id, name: id, installed: true, note: 'ok', ...over })
const NEON = ['gemini-4-neon-low', 'gemini-4-neon-high', 'gemini-4-carbon-high']
const host = withPicks([agent('claude'), agent('codex', { installed: false, note: 'não instalado' }), agent('antigravity', { picks: supportedPicks('antigravity', NEON) })])

test('neon offers only the efforts agy lists; claude and codex take the app list', () => {
  assert.deepEqual(supportedPicks('antigravity', NEON), [{ family: 'neon', id: 'gemini-4-neon', efforts: ['low', 'high'] }])
  assert.deepEqual(supportedPicks('antigravity'), [])
  assert.deepEqual(supportedPicks('codex'), [{ family: 'codex', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }])
})

test('an old host offers nothing, a typed prefix included, and says to update it', () => {
  const old = [agent('claude'), agent('codex'), agent('antigravity')]
  for (const id of ['claude', 'codex', 'antigravity'] as const) assert.match(whyNot(old, 'Windows', id)!, /Atualize o BrandyTerm em Windows/)
  assert.equal(offeredPick(old, 'Windows', 'opus', 'high'), undefined)
  assert.match(sendProblem('!opus-high oi', false, undefined, old, 'Windows')!, /Atualize/)
  assert.match(sendProblem('!opus-high oi', false, 'claude', old, 'Windows')!, /Atualize/)
  assert.equal(sendProblem('oi', false, undefined, old, 'Windows'), undefined)
  assert.match(whyNot([], 'Windows', 'claude')!, /Atualize/)
  // this computer, with a list cached by the version before
  assert.equal(whyNot(old, undefined, 'claude', 'opus', 'high'), undefined)
})

test('a CLI found but not logged in keeps its own note, with nothing to install', () => {
  const found = withPicks([agent('codex', { installed: false, found: true, loggedIn: false, note: 'sem login' })])
  assert.equal(whyNot(found, 'Windows', 'codex'), 'Codex indisponível em Windows: sem login.')
})

test('a host without the CLI says so and points to Instalar', () => {
  assert.match(whyNot(host, 'Windows', 'codex')!, /Codex indisponível em Windows: CLI não instalado, use Instalar no painel Agentes/)
  assert.match(sendProblem('!codex-max oi', false, undefined, host, 'Windows')!, /indisponível em Windows/)
})

test('a host without the model or the effort refuses it and never swaps it', () => {
  assert.match(sendProblem('!neon-medium oi', false, undefined, host, 'Windows')!, /não aceita o esforço médio em Windows/)
  assert.equal(sendProblem('!neon-high oi', false, undefined, host, 'Windows'), undefined)
  const none = withPicks([agent('claude'), agent('antigravity', { picks: [] })])
  assert.match(sendProblem('!neon-high oi', false, 'antigravity', none, 'Windows')!, /Gemini 4 Neon não está disponível em Windows/)
  assert.equal(offeredPick(none, 'Windows', 'neon', 'high'), undefined)
  const other = [agent('claude', { picks: [{ family: 'opus', id: 'claude-opus-5', efforts: ['high'] }] })]
  assert.match(whyNot(other, 'Windows', 'claude', 'opus', 'high')!, /outra versão de opus/)
  const unknown = withPicks([agent('claude'), agent('antigravity')])
  assert.match(whyNot(unknown, 'Windows', 'antigravity')!, /ainda não confirmou/)
})

test('an offered choice keeps the effort asked, else takes the highest listed', () => {
  assert.equal(offeredPick(host, 'Windows', 'neon', 'low')!.effort, 'low')
  assert.equal(offeredPick(host, 'Windows', 'neon', 'max')!.effort, 'high')
})

test('the machine that runs refuses what its agy did not list', () => {
  assert.match(unlistedPrefix('!neon-xhigh oi', false, undefined, host)!, /não aceita o esforço extra alto neste computador/)
  assert.equal(unlistedPrefix('!neon-high oi', false, 'antigravity', host), undefined)
  assert.equal(unlistedPrefix('oi', false, undefined, host), undefined)
  assert.equal(unlistedPrefix('!neon-xhigh oi', false, undefined, []), undefined)
})

test('neon is not offered on this computer before agy lists it', () => {
  const unread = [agent('claude'), agent('antigravity')]
  assert.match(whyNot(unread, undefined, 'antigravity', 'neon')!, /ainda não foi confirmado pelo CLI neste computador/)
  assert.equal(offeredPick(unread, undefined, 'neon', 'high'), undefined)
  assert.match(unlistedPrefix('!neon-high oi', false, undefined, unread)!, /ainda não foi confirmado/)
})

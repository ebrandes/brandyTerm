import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_FAMILIES, generalPrefix, messageModelLabel, parseModelPrefix, prefixOf, resolveModel, threadModel, threadPrefix } from './model-prefix.ts'

const pick = (text: string) => {
  const r = parseModelPrefix(text)
  assert.equal(r.kind, 'pick', JSON.stringify(r))
  return r as Extract<typeof r, { kind: 'pick' }>
}
const error = (text: string, files = false) => {
  const r = parseModelPrefix(text, files)
  assert.equal(r.kind, 'error', JSON.stringify(r))
  return (r as Extract<typeof r, { kind: 'error' }>).message
}

test('!fable-high picks the family, its latest version and the effort, and leaves the text', () => {
  assert.deepEqual(pick('!fable-high oi'), { kind: 'pick', pick: { family: 'fable', agent: 'claude', id: 'claude-fable-5-2', label: 'Fable 5.2', effort: 'high' }, text: 'oi' })
})

test('case does not matter and the rest keeps its line breaks', () => {
  const r = pick('  !FABLE-High\nlinha um\nlinha dois')
  assert.deepEqual([r.pick.family, r.pick.effort, r.text], ['fable', 'high', 'linha um\nlinha dois'])
})

test('every Claude family takes the five efforts, codex too', () => {
  for (const family of ['fable', 'opus', 'sonnet', 'haiku', 'codex']) {
    for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) assert.equal(pick(`!${family}-${effort} x`).pick.effort, effort)
  }
  assert.deepEqual(pick('!codex-low x').pick, { family: 'codex', agent: 'codex', label: 'Codex', effort: 'low' })
})

test('neon is the Antigravity family: four efforts, carried inside the model id', () => {
  assert.deepEqual(pick('!neon-xhigh x').pick, { family: 'neon', agent: 'antigravity', id: 'gemini-4-neon', label: 'Gemini 4 Neon', effort: 'xhigh', effortInId: true })
  assert.match(error('!neon-max x'), /max.*low, medium, high, xhigh\./)
  assert.equal(threadModel(pick('!neon-high x').pick), 'gemini-4-neon-high')
  assert.equal(resolveModel('gemini-4-neon-high'), 'gemini-4-neon-high')
})

test('a thread takes only a prefix of its own agent', () => {
  assert.equal(threadPrefix('!opus-high x', 'claude').kind, 'pick')
  assert.equal(threadPrefix('!opus x', 'codex').kind, 'none')
  const r = threadPrefix('!codex-high x', 'claude')
  assert.match(r.kind === 'error' ? r.message : '', /^Esta thread é do Claude: .*!codex-high é do Codex/)
  assert.equal(threadPrefix('!neon-low', 'antigravity', true).kind, 'pick')
  assert.equal(generalPrefix('!neon-low x', 'antigravity').kind, 'pick')
})

test('an unknown family is an error that lists the families', () => {
  const message = error('!foo-high x')
  for (const f of MODEL_FAMILIES) assert.ok(message.includes(f.family), message)
  assert.match(message, /foo/)
})

test('an unknown effort is an error that lists the efforts', () => {
  assert.match(error('!opus-ultra x'), /ultra.*low, medium, high, xhigh, max/)
  assert.match(error('!claude-fable-high x'), /claude-fable/)
  assert.match(error('!fable- x'), /low, medium/)
  assert.match(error('!fable-high, x'), /high,/)
})

test('a prefix with nothing to say is an error, unless files go with it', () => {
  assert.match(error('!fable-high'), /depois do prefixo/)
  assert.equal(parseModelPrefix('!fable-high', true).kind, 'pick')
})

test('the older shortcuts and ordinary text are not prefixes', () => {
  for (const text of ['!opus x', '!plano x', '!! x', 'oi', 'use !fable-high', '! fable-high x', '']) assert.equal(parseModelPrefix(text).kind, 'none', text)
})

test('resolveModel turns a family into its latest id and leaves other names alone', () => {
  assert.deepEqual(['fable', 'opus', 'sonnet', 'haiku'].map(resolveModel), ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'])
  assert.deepEqual([resolveModel('claude-opus-4-1'), resolveModel('codex'), resolveModel(undefined)], ['claude-opus-4-1', 'codex', undefined])
})

test('a thread keeps the family name; codex has none, so its CLI default runs', () => {
  assert.deepEqual([threadModel(pick('!opus-low x').pick), threadModel(pick('!codex-low x').pick)], ['opus', undefined])
  assert.equal(prefixOf(pick('!Opus-LOW x').pick), '!opus-low ')
})

test('the bubble label', () => {
  assert.equal(messageModelLabel({ label: 'Fable 5.2', effort: 'high' }), 'Fable 5.2 · alto')
  assert.equal(messageModelLabel({ label: 'Codex', effort: 'xhigh', threadsOnly: true }), 'threads: Codex · extra alto')
})

test('the general chat only takes a prefix of its own agent', () => {
  assert.equal(generalPrefix('!fable-high x', 'claude').kind, 'pick')
  const r = generalPrefix('!fable-high x', 'codex')
  assert.equal(r.kind, 'error')
  assert.match((r as { message: string }).message, /O chat geral está com Codex/)
  assert.equal(generalPrefix('!codex-high x', 'antigravity').kind, 'error')
  assert.equal(generalPrefix('oi', 'antigravity').kind, 'none')
})

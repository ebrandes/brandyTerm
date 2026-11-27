import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAgyParser } from './antigravity-events.ts'
import type { AgentEvent } from './types.ts'

const OK_END = { code: 0, stderr: '', cancelled: false }

function replay(lines: string[], end = OK_END) {
  const events: AgentEvent[] = []
  const parser = createAgyParser((e) => events.push(e))
  for (const l of lines) parser.line(l)
  parser.end(end)
  const of = <K extends AgentEvent['kind']>(k: K) => events.filter((e): e is Extract<AgentEvent, { kind: K }> => e.kind === k)
  assert.equal(of('done').length, 1, 'exactly one done')
  return { of, done: of('done')[0] }
}

const fixture = (name: string) => readFileSync(new URL(`./fixtures/agy-${name}.jsonl`, import.meta.url), 'utf8').trim().split('\n')
const result = (extra: object) => JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '', ...extra } })

test('a normal turn: session, tool activity, one usage and the answer', () => {
  const r = replay(fixture('ok'))
  assert.equal(r.of('session')[0].sessionId, '4f25f635-2f3c-482a-a4ae-e29886460cc6')
  assert.ok(r.of('activity').some((a) => a.text.includes('README.md')))
  assert.deepEqual(r.of('usage'), [{ kind: 'usage', input: 14534, output: 555, cached: 9790 }])
  assert.equal(r.done.ok, true)
  assert.match(r.done.text, /^O bug está em/)
  assert.deepEqual(r.of('context').at(-1), { kind: 'context', used: 12477 })
})

test('the text deltas add up to the answer when the result brings none', () => {
  const lines = fixture('ok')
  const full = JSON.parse(lines.at(-1)!).result.response
  const r = replay([...lines.slice(0, -1), result({})])
  assert.equal(r.done.text.trim(), full.trim())
})

// result.usage is cumulative per conversation: only the steps belong to this turn
test('a resumed turn counts only its own steps', () => {
  const r = replay(fixture('resume'))
  assert.deepEqual(r.of('usage'), [{ kind: 'usage', input: 3219, output: 193, cached: 10903 }])
})

test('without step usage the result usage is used', () => {
  const r = replay([result({ response: 'oi', usage: { input_tokens: 5, output_tokens: 2, cache_read_tokens: 1 } })])
  assert.deepEqual(r.of('usage'), [{ kind: 'usage', input: 5, output: 2, cached: 1 }])
})

test('a denied action is reported as pending, not as success in silence', () => {
  for (const name of ['resume', 'denied', 'rule-denied']) {
    const r = replay(fixture(name))
    assert.equal(r.done.ok, true, name)
    assert.match(r.done.text, /^PENDENTE: .*(Edit|read|Read)/im, name)
    assert.ok(r.of('activity').some((a) => /negad/i.test(a.text)), name)
  }
})

test('a subagent shows as activity and the turn still ends once', () => {
  const r = replay(fixture('subagent'))
  assert.ok(r.of('activity').some((a) => /subagente/i.test(a.text)))
  assert.equal(r.done.ok, true)
})

test('an empty answer with no denial is a failure', () => {
  const r = replay([result({})])
  assert.equal(r.done.ok, false)
  assert.equal(r.done.error, 'Antigravity não respondeu (cota esgotada?)')
})

test('an error result is readable and opens no session', () => {
  const r = replay(fixture('model-error'), { code: 1, stderr: 'error: invalid model selection', cancelled: false })
  assert.equal(r.done.ok, false)
  assert.match(r.done.error!, /invalid model selection/)
  assert.equal(r.of('session').length, 0)
})

test('a process that dies without a result explains itself', () => {
  const quota = replay([], { code: 3, stderr: 'x\nAGY_ERROR: quota exceeded\n', cancelled: false })
  assert.equal(quota.done.error, 'AGY_ERROR: quota exceeded')
  assert.equal(replay([], { code: 2, stderr: '', cancelled: false }).done.error, 'agy saiu com código 2')
})

test('cancel says so and still counts the tokens already spent', () => {
  const r = replay(fixture('ok').slice(0, 3), { code: 1, stderr: '', cancelled: true })
  assert.equal(r.done.error, 'cancelado')
  assert.deepEqual(r.of('usage'), [{ kind: 'usage', input: 11847, output: 310, cached: 0 }])
})

test('fields in an unexpected shape do not throw', () => {
  const step = JSON.stringify({ event: 'step_update', step_update: { step_type: 'subagent', state: 'ACTIVE', subagent_info: { subagents: 'x' } } })
  const r = replay([step, result({ response: 'a', denied_actions: 'x' })])
  assert.equal(r.done.text, 'a')
})

test('noise and a second result are ignored', () => {
  const r = replay(['not json', 'null', result({ response: 'a' }), result({ response: 'b' })])
  assert.equal(r.done.text, 'a')
})

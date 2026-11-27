import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudePush } from './claude-push.ts'
import { claudeStream } from './claude-events.ts'
import { runOnce } from '../run.ts'
import type { AgentAdapter, AgentEvent, RunHandle } from './types.ts'

type Done = Extract<AgentEvent, { kind: 'done' }>
const done = (text: string, ok = true): Done => ({ kind: 'done', ok, text, error: ok ? undefined : text })
const life = (command_uuid: string, state: string) => ({ type: 'command_lifecycle', command_uuid, state })

test('a CLI that does not report message lifecycle gets nothing mid-turn', () => {
  const t = claudePush('first')
  t.observe({ type: 'system', subtype: 'init' })
  t.observe(life('other', 'queued'))
  assert.equal(t.add('a'), undefined)
})

test('a message read inside the turn: one result ends it', () => {
  const t = claudePush('first')
  t.observe(life('first', 'started'))
  const read = t.add('a')!
  assert.equal(read(), false)
  t.observe(life('a', 'queued'))
  t.observe(life('a', 'started'))
  assert.equal(read(), true)
  assert.deepEqual(t.result(done('feito')), done('feito'))
  // after the end nothing else is accepted
  assert.equal(t.add('b'), undefined)
})

test('a message that arrives too late opens a second turn: its result ends the run, keeping both texts', () => {
  const t = claudePush('first')
  t.observe(life('first', 'queued'))
  const read = t.add('a')!
  t.observe(life('a', 'queued'))
  assert.equal(t.result(done('primeira resposta')), undefined)
  t.observe(life('a', 'started'))
  assert.equal(read(), true)
  assert.equal(t.result(done('segunda resposta'))!.text, 'primeira resposta\n\nsegunda resposta')
})

test('a failed result ends the run even with a message not read', () => {
  const t = claudePush('first')
  t.observe(life('first', 'started'))
  const read = t.add('a')!
  assert.equal(t.result(done('erro', false))!.ok, false)
  assert.equal(read(), false)
})

test('a message the CLI drops while the result is held releases it, and counts as not read', () => {
  const t = claudePush('first')
  t.observe(life('first', 'started'))
  const read = t.add('a')!
  assert.equal(t.result(done('resposta')), undefined)
  assert.equal(t.observe(life('a', 'cancelled'))!.text, 'resposta')
  assert.equal(read(), false)
})

test('claudeStream marks the end of a tool call', () => {
  const events: AgentEvent[] = []
  const s = claudeStream((e) => events.push(e), 'acc')
  s.handle({ type: 'user', message: { content: [{ type: 'text', text: 'oi' }] } })
  assert.deepEqual(events, [])
  s.handle({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1' }, { type: 'tool_result', tool_use_id: '2' }] } })
  assert.deepEqual(events, [{ kind: 'tool-end', id: '1' }, { kind: 'tool-end', id: '2' }])
})

test('runOnce pushes into the current execution, and says no for an agent that cannot', () => {
  const got: string[] = []
  const adapter = (push?: RunHandle['push']): AgentAdapter =>
    ({ id: 'codex', run: () => ({ done: new Promise<void>(() => {}), cancel() {}, push }) }) as unknown as AgentAdapter
  const opts = { cwd: '/tmp', prompt: 'x', tools: 'work' as const }
  assert.equal(runOnce(adapter(), opts).handle.push!('um', []), false)
  const yes = runOnce(adapter((text) => (got.push(text), () => true)), opts).handle.push!('um', [])
  assert.ok(yes)
  assert.deepEqual(got, ['um'])
})

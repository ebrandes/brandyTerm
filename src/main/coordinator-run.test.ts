import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { coordinatorRunOpts } from './coordinator-run.ts'
import { buildOptions, sameLive } from './adapters/claude-sdk.ts'
import { modelArgs } from './adapters/claude.ts'
import { codexArgs } from './adapters/codex.ts'
import { parseModelPrefix } from '../shared/model-prefix.ts'
import type { Project } from '../shared/types.ts'

const project = { id: 'p', path: process.cwd(), coordinator: { sessionId: 's1' } } as unknown as Project
const canUse: CanUseTool = async () => ({ behavior: 'deny', message: 'no' })
const pick = (text: string) => {
  const r = parseModelPrefix(text)
  assert.equal(r.kind, 'pick')
  return (r as Extract<typeof r, { kind: 'pick' }>).pick
}

test('!fable-high reaches the Agent SDK call of the coordinator as the latest Fable, high', () => {
  const o = buildOptions(coordinatorRunOpts(project, 'claude', 'oi', undefined, pick('!fable-high x')), {}, canUse)
  assert.deepEqual([o.model, o.effort, o.resume], ['claude-fable-5-2', 'high', 's1'])
})

test('!codex-high reaches the codex command line', () => {
  const args = codexArgs(coordinatorRunOpts(project, 'codex', 'oi', undefined, pick('!codex-high x')))
  assert.ok(args.includes('model_reasoning_effort="high"'), args.join(' '))
  assert.ok(!args.includes('-m'), args.join(' '))
})

test('without a pick, or with another agent pick, the coordinator keeps its defaults', () => {
  for (const p of [undefined, pick('!codex-max x')]) {
    const o = coordinatorRunOpts(project, 'claude', 'oi', undefined, p)
    assert.deepEqual([o.model, o.effort, o.keepAlive, o.tools], [undefined, 'medium', 'p', 'none'])
  }
  assert.equal(coordinatorRunOpts(project, 'codex', 'oi').effort, 'low')
})

test('a thread that inherited a family runs its latest version on the CLI path too', () => {
  assert.deepEqual(modelArgs({ model: 'opus', effort: 'max' }), ['--model', 'claude-opus-5-5', '--effort', 'max'])
  assert.deepEqual(modelArgs({}), [])
})

test('the kept-alive session is not reused when only the effort or the model changes', () => {
  const l = { session: { alive: true, sessionId: 's1' }, account: 'a', model: 'fable', effort: 'medium' as const }
  const opts = { sessionId: 's1', model: 'fable', effort: 'medium' as const }
  assert.equal(sameLive(l, opts, 'a'), true)
  assert.equal(sameLive(l, { ...opts, effort: 'high' }, 'a'), false)
  assert.equal(sameLive(l, { ...opts, model: undefined }, 'a'), false)
  assert.equal(sameLive(l, opts, 'b'), false)
})

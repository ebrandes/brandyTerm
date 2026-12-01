import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Project, Thread } from '../shared/types.ts'
import { applyThreadEvent } from './thread-events.ts'

const make = () => ({ p: { id: 'p', path: '/p' } as Project, t: { id: 't', state: 'running', todos: [], steps: [] } as unknown as Thread })
const mcp = { kind: 'mcp', name: 'linear' } as const
const skill = { kind: 'skill', name: 'tdd' } as const

test('a use lights the badge and enters the history; the end of the call puts the MCP out', () => {
  const { p, t } = make()
  assert.equal(applyThreadEvent(p, t, { kind: 'use', use: mcp, id: '1' }), true)
  assert.deepEqual(t.using, [mcp])
  assert.deepEqual(t.used, [{ ...mcp, count: 1 }])
  assert.equal(applyThreadEvent(p, t, { kind: 'tool-end', id: '1' }), true)
  assert.equal(t.using?.length ?? 0, 0)
  assert.deepEqual(t.used, [{ ...mcp, count: 1 }])
})

test('the end of the run puts everything out and keeps the history', () => {
  const { p, t } = make()
  applyThreadEvent(p, t, { kind: 'use', use: skill, id: '2' })
  applyThreadEvent(p, t, { kind: 'done', ok: true, text: '' })
  assert.equal(t.using, undefined)
  assert.deepEqual(t.used, [{ ...skill, count: 1 }])
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createActionReport } from './agent-action-report.ts'
import type { ActionStatus, AgentActionReport } from '../shared/agent-actions.ts'

const status = (state: ActionStatus['state'], lines: string[] = []): ActionStatus => ({ agent: 'codex', kind: 'install', state, lines })

test('a start and an end go out at once; output in between is held and cut', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  const sent: AgentActionReport[] = []
  const report = createActionReport((r) => sent.push(r))
  report.update(status('running'))
  assert.equal(sent.length, 1)
  const many = Array.from({ length: 40 }, (_, i) => `l${i}-${'x'.repeat(500)}`)
  for (let i = 1; i <= 40; i++) report.update(status('running', many.slice(0, i)))
  assert.equal(sent.length, 1)
  t.mock.timers.tick(500)
  assert.equal(sent.length, 2)
  assert.equal(sent[1].status!.lines.length, 12)
  assert.equal(sent[1].status!.lines[0].length, 200)
  report.update(status('done'))
  assert.equal(sent.length, 3)
  assert.equal(sent[2].status!.run, sent[0].status!.run)
  report.update(status('running'))
  assert.notEqual(sent[3].status!.run, sent[0].status!.run)
  t.mock.timers.tick(5000)
  assert.equal(sent.length, 4)
})

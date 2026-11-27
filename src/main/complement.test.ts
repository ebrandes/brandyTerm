import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchText } from './coordinator-batch.ts'
import { chainJob, type ChainHost } from './coordinator-queue.ts'
import { parsePlan } from './coordinator.ts'
import { enqueueMessage } from './message-queue.ts'
import { dispatchReplies } from './plan-dispatch.ts'
import { later, ok, queueRig } from './thread-queue.fixture.ts'
import { deliverToThread } from './thread-queue.ts'
import type { AgentId, Attachment, Thread } from '../shared/types.ts'
import type { RunResult } from './run.ts'

/** The whole case: a request already has its thread, and the user sends what was left out of it. */

const installed = new Map<AgentId, string[]>([['claude', ['sonnet']], ['codex', []]])
const complement = 'No login do painel, trate também o logout.'
const tick = () => new Promise((r) => setTimeout(r, 5))

function scenario(results: (RunResult | Promise<RunResult>)[], over: Partial<Thread> = {}, push = false) {
  const r = queueRig(results, { plan: undefined, sessionId: 's1', ...over }, { push })
  r.p.threads.push(r.t)
  r.start('arrumar o login', false)
  const plan = parsePlan({ reply: 'Repassei para “Login”.', tasks: [], forward: [{ threadTitle: 'Login', text: complement }] }, '', installed)
  const sender = {
    sendToThread: (_p: unknown, id: string, text: string, atts: Attachment[] = []) => {
      assert.equal(id, r.t.id)
      deliverToThread(r.host.msg, r.p, r.t, text, atts, false, (prompt, files) => r.start(prompt, true, files))
    },
    askThread: () => ''
  }
  const files = [{ name: 'tela.png', path: '/tmp/tela.png' } as Attachment]
  return { ...r, plan, files, sent: dispatchReplies(sender, r.p, plan, files) }
}

const said = (t: Thread) => t.messages.filter((m) => m.author === 'user').map((m) => m.text)

test('request + complement: one thread, and the running agent gets the complement mid-turn', () => {
  const turn = later()
  const r = scenario([turn.result], {}, true)
  assert.deepEqual([r.plan.tasks, r.p.threads.length], [[], 1])
  assert.deepEqual([r.sent.forwarded, r.sent.notes], [['t'], []])
  assert.deepEqual(r.t.queued!.map((q) => [q.text, q.attachments]), [[complement, r.files]])
  r.emit({ kind: 'tool-end' })
  assert.deepEqual(r.pushed, [complement])
  assert.deepEqual(said(r.t), [complement])
  assert.equal(r.t.queued, undefined)
})

test('request + complement with an agent that takes nothing mid-turn: it is the next turn of the same session', async () => {
  const first = later()
  const second = later()
  const r = scenario([first.result, second.result], { agent: 'codex' })
  r.emit({ kind: 'tool-end' })
  assert.equal(r.runs.length, 1)
  first.resolve(ok('pronto', 's1'))
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.prompt, o.sessionId]), [['arrumar o login', 's1'], [complement, 's1']])
  assert.deepEqual(r.runs[1].attachments, r.files)
  assert.deepEqual(said(r.t), [complement])
  assert.equal(r.p.threads.length, 1)
})

test('request + complement sent while the coordinator is busy reach it together, in one turn', async () => {
  const r = queueRig([])
  const turns: string[] = []
  let release = () => {}
  const host: ChainHost = {
    chains: new Map(),
    fail: () => {},
    touch: () => {},
    deliver: (_p, items) => void turns.push(batchText(items))
  }
  chainJob(host, r.p, () => new Promise<void>((done) => (release = done)))
  enqueueMessage(r.p, { text: 'arrumar o login' })
  enqueueMessage(r.p, { text: 'ah, e também o logout' })
  await tick()
  release()
  await tick()
  assert.equal(turns.length, 1)
  assert.match(turns[0], /1\. arrumar o login\n2\. ah, e também o logout/)
  assert.equal(r.p.queued, undefined)
})

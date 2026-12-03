import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withHost } from './server-rig.ts'
import { takeChoices } from '../thread-pick.ts'
import { mergeStates } from '../../renderer/src/remote/merge.ts'
import { sendProblem, supportedPicks, whyNot, withPicks } from '../../shared/model-support.ts'
import type { AppState, Thread } from '../../shared/types.ts'

const info = (id: 'claude' | 'antigravity') => ({ id, name: id, installed: true, note: 'ok' })
const local = { projects: [], agents: withPicks([info('claude')]) } as unknown as AppState

test('the selector of a remote project reads the host agents, and the prefix reaches it', () => withHost(async (e) => {
  e.state.agents = withPicks([info('claude'), { ...info('antigravity'), picks: supportedPicks('antigravity', ['gemini-4-neon-high']) }])
  const ch = await e.connect()
  const state = await ch.request('state:get', undefined) as AppState
  const merged = mergeStates(local, [{ info: { machine: e.machine, online: true } as never, state }])
  const agents = merged.projects[0].machine!.agents!
  assert.deepEqual(merged.agents, local.agents)
  assert.equal(whyNot(agents, 'Host', 'antigravity', 'neon', 'high'), undefined)
  assert.match(whyNot(agents, 'Host', 'antigravity', 'neon', 'low')!, /não aceita o esforço baixo em Host/)
  assert.match(whyNot(agents, 'Host', 'codex')!, /Codex indisponível em Host/)

  const text = '!neon-high olha isto'
  assert.equal(sendProblem(text, false, 'antigravity', agents, 'Host'), undefined)
  await ch.request('chat:send', { projectId: 'a', threadId: 't', text })
  const sent = e.calls.find((c) => c.channel === 'chat:send')!.arg as { text: string }
  const thread = { agent: 'antigravity', effort: 'low' } as Thread
  assert.deepEqual(takeChoices(thread, [{ text: sent.text, byUser: true }]).texts, ['olha isto'])
  assert.deepEqual([thread.model, thread.effort], ['gemini-4-neon-high', 'high'])
  ch.close()
}))

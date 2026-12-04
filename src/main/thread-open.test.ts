import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openFromThread, type OpenHost } from './thread-open.ts'
import { newThread } from './new-thread.ts'
import { appGateway } from './apply-gateway.ts'
import type { ApplyQueue } from './apply-queue.ts'
import type { Message, Project, Thread } from '../shared/types.ts'

let n = 0
const msg: OpenHost['msg'] = (author, text, extra = {}) => ({ id: String(++n), author, time: new Date().toISOString(), text, ...extra }) as Message

function setup(running = 0) {
  const author = { id: 'a', title: 'Roteiro', agent: 'codex', state: 'running', runAt: '2026-01-01T00:00:00Z', messages: [] } as unknown as Thread
  const others = Array.from({ length: Math.max(0, running - 1) }, (_, i) => ({ id: `r${i}`, title: `R${i}`, state: 'running' }) as unknown as Thread)
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', threads: [author, ...others], processes: [], messages: [] as Message[] } as unknown as Project
  let pumps = 0
  const host: OpenHost = {
    state: { projects: [p] },
    installed: () => new Map([['claude', ['sonnet']], ['codex', []]]),
    msg,
    createThread: (q, task, requestId) => {
      const t = newThread(task, requestId, [], msg, false)
      q.threads.push(t)
      return t
    },
    pump: (q) => {
      pumps++
      let active = q.threads.filter((t) => t.state === 'running').length
      for (const t of q.threads) if (t.state === 'queued' && active < 4) (t.state = 'running'), active++
    }
  }
  const open = (args: Record<string, unknown>) => openFromThread(host, 'p', 'a', args, async (tasks) => tasks)
  return { p, host, author, open, pumps: () => pumps }
}

const args = { title: 'Vozes', objective: 'gere a voz provisória' }

test('open_thread creates the thread, tells the main chat and starts it', async () => {
  const s = setup(1)
  const out = await s.open(args)
  const t = s.p.threads.at(-1)!
  assert.equal(t.title, 'Vozes')
  assert.equal(t.agent, 'codex')
  assert.equal(t.tier, 'padrao')
  assert.equal(s.pumps(), 1)
  const note = s.p.messages.at(-1)!
  assert.equal(note.author, 'system')
  assert.equal(note.text, 'A thread “Roteiro” abriu a thread “Vozes”.')
  assert.deepEqual(note.threads, [t.id])
  assert.match(out, /rodando/)
  assert.match(out, /não peça ao usuário/i)
})

test('with four running the new thread waits in line and the answer says so', async () => {
  const s = setup(4)
  assert.match(await s.open(args), /na fila \(espera memória livre\); começa sozinha/)
  assert.equal(s.p.threads.at(-1)!.state, 'queued')
})

test('open_thread refuses what cannot become a thread', async () => {
  const s = setup(1)
  await assert.rejects(s.open({ title: ' ', objective: 'o' }), /título/)
  await assert.rejects(s.open({ title: 'T' }), /objetivo/)
  await assert.rejects(s.open({ ...args, agent: 'antigravity' }), /não está instalado/)
  s.author.agent = 'antigravity'
  await assert.rejects(s.open(args), /só leitura/)
  assert.equal(s.p.threads.length, 1)
  assert.equal(s.p.messages.length, 0)
})

test('one turn of a thread opens at most four; the next turn starts over', async () => {
  const s = setup(1)
  for (const title of ['A', 'B', 'C', 'D']) await s.open({ ...args, title })
  await assert.rejects(s.open({ ...args, title: 'E' }), /4 threads/)
  s.author.runAt = '2026-01-01T01:00:00Z'
  await s.open({ ...args, title: 'D' })
})

test('the app gateway serves open_thread', async () => {
  const s = setup(1)
  const call = appGateway({} as ApplyQueue, { ...s.host, sendToThread() {}, touch() {} }, async (tasks) => tasks)
  const out = await call({ projectId: 'p', threadId: 'a' }, { id: 1, token: '', op: 'app', tool: 'open_thread', args }, new AbortController().signal)
  assert.match(JSON.stringify(out), /Vozes/)
  assert.equal(s.p.threads.length, 2)
})

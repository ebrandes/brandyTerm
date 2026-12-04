import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Message, Project, Thread } from '../shared/types.ts'
import { MAX_PEER_MESSAGES, PEER_PER_TURN, pairCount, peerSender, peerText } from '../shared/thread-peer.ts'
import { appGateway } from './apply-gateway.ts'
import type { ApplyQueue } from './apply-queue.ts'
import { enqueueMessage } from './message-queue.ts'
import { blockedBy, linkAfter, messageThread, resetPeers, wakeIdle, type PeerHost } from './thread-peer.ts'
import { threadLine } from './thread-status.ts'
import type { PlannedTask } from './coordinator.ts'

let n = 0
const msg = (author: Message['author'], text: string, extra: Partial<Message> = {}) => ({ id: String(++n), author, time: '', text, ...extra }) as Message
const th = (id: string, title: string, state: Thread['state'], extra: Partial<Thread> = {}) =>
  ({ id, title, state, agent: 'claude', objective: `obj ${title}`, runAt: 't1', sessionId: 's', messages: [msg('coordinator', 'obj')], todos: [], steps: [], createdAt: new Date().toISOString(), ...extra }) as unknown as Thread

const FULL = 4

function setup(threads: Thread[]) {
  const p = { id: 'p', name: 'Demo', threads, messages: [] as Message[], synthesized: [] as string[] } as unknown as Project
  const started: { id: string; prompt: string }[] = []
  const host: PeerHost = {
    state: { projects: [p] },
    installed: () => new Map(),
    msg,
    createThread: () => { throw new Error('unused') },
    // the Engine's way: a busy thread queues the message
    sendToThread: (_q, id, text) => {
      const t = threads.find((x) => x.id === id)!
      if (t.state === 'running' || t.state === 'queued') enqueueMessage(t, { text })
      else started.push({ id, prompt: text })
    },
    // a stand-in for the memory gate: room for FULL running threads
    pump: (q) => wakeIdle(q, () => ({ ok: q.threads.filter((t) => t.state === 'running').length < FULL }), msg, (t, prompt) => (t.state = 'running', started.push({ id: t.id, prompt }))),
    touch: () => {}
  }
  const send = (from: string, to: string, text = 'ajuste isto') => messageThread(host, 'p', from, { to, text })
  return { p, host, started, send }
}

test('a message to a running thread queues with the sender header, is logged and counted', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'running')
  const s = setup([a, r])
  const out = s.send('r', 'Autora', 'falta teste')
  assert.match(out, /entregue/)
  assert.equal(a.queued?.length, 1)
  assert.equal(peerSender(a.queued![0].text), 'Revisora')
  assert.match(a.queued![0].text, /falta teste/)
  const note = s.p.messages.at(-1)!
  assert.equal(note.author, 'system')
  assert.deepEqual(note.threads, ['r', 'a'])
  assert.equal(r.peers!.a.sent, 1)
})

test('a message to a done thread waits in its queue and a pump with room wakes it', () => {
  const a = th('a', 'Autora', 'done')
  const r = th('r', 'Revisora', 'running')
  const s = setup([a, r])
  s.send('r', 'Autora', 'corrija')
  assert.equal(s.started.length, 1)
  assert.equal(s.started[0].id, 'a')
  assert.match(s.started[0].prompt, /corrija/)
})

test('without room the message stays queued and starts at the next pump', () => {
  const a = th('a', 'Autora', 'done')
  const others = Array.from({ length: FULL }, (_, i) => th(`x${i}`, `Outra ${i}`, 'running'))
  const s = setup([a, ...others])
  others[0].peers = undefined
  s.send('x0', 'Autora')
  assert.equal(s.started.length, 0)
  assert.equal(a.queued?.length, 1)
  others[1].state = 'done'
  s.host.pump(s.p)
  assert.equal(s.started.length, 1)
})

test('wakeIdle asks the gate before each wake and stops at the first refusal', () => {
  const a = th('a', 'A', 'done')
  const b = th('b', 'B', 'done')
  const idle = th('c', 'C', 'done')
  enqueueMessage(a, { text: 'um' })
  enqueueMessage(b, { text: 'dois' })
  const p = { id: 'p', threads: [idle, a, b], messages: [], synthesized: [] } as unknown as Project
  const woke: string[] = []
  let asked = 0
  // admits one: the second is refused and stays in line
  wakeIdle(p, () => ({ ok: ++asked === 1 }), msg, (t) => void woke.push(t.id))
  assert.deepEqual(woke, ['a'])
  assert.equal(asked, 2)
  assert.equal(b.queued?.length, 1)
})

test('the reply goes back and adds to the same pair', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'running')
  const s = setup([a, r])
  s.send('r', 'Autora')
  s.send('a', 'Revisora', 'feito')
  assert.equal(pairCount(a, r), 2)
  assert.equal(r.queued?.length, 1)
})

test('the pair stops after the ceiling, telling the thread to end with PENDENTE', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'running')
  const s = setup([a, r])
  for (let i = 0; i < MAX_PEER_MESSAGES; i++) {
    a.runAt = r.runAt = `turn${i}`
    s.send(i % 2 ? 'a' : 'r', i % 2 ? 'Revisora' : 'Autora')
  }
  const before = s.p.messages.length
  assert.throws(() => s.send('r', 'Autora'), /PENDENTE/)
  assert.equal(s.p.messages.length, before)
  assert.equal(pairCount(a, r), MAX_PEER_MESSAGES)
})

test('one turn sends a few messages only; resetPeers clears the pair', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'running')
  const s = setup([a, r])
  for (let i = 0; i < PEER_PER_TURN; i++) s.send('r', 'Autora')
  assert.throws(() => s.send('r', 'Autora'), /neste turno/)
  r.runAt = 't2'
  s.send('r', 'Autora')
  resetPeers(s.p, a)
  assert.equal(pairCount(a, r), 0)
  assert.equal(r.peers, undefined)
})

test('refused targets change nothing', () => {
  const r = th('r', 'Revisora', 'running')
  const cases: [string, Thread][] = [
    ['inexistente', th('z', 'Zeta', 'done')],
    ['failed', th('f', 'Falhou', 'failed')],
    ['cancelled', th('c', 'Cancelada', 'cancelled')],
    ['interrupted', th('i', 'Interrompida', 'interrupted')],
    ['retired', th('t', 'Aposentada', 'done', { retired: { reason: 'discarded', at: '' } })],
    ['antigravity', th('g', 'Leitora', 'running', { agent: 'antigravity' })],
    ['sem sessão', th('n', 'Sem sessao', 'done', { sessionId: undefined })]
  ]
  for (const [what, target] of cases) {
    const s = setup([r, target])
    const to = what === 'inexistente' ? 'Nao existe' : target.title
    assert.throws(() => s.send('r', to), /./, what)
    assert.equal(s.p.messages.length, 0, what)
    assert.equal(target.queued, undefined, what)
    assert.equal(r.peers, undefined, what)
  }
  const s = setup([r])
  assert.throws(() => s.send('r', 'Revisora'), /Não achei/)
  const amb = setup([r, th('a1', 'Autora do Login', 'running'), th('a2', 'Autora do Logout', 'running')])
  assert.throws(() => amb.send('r', 'Autora do'), /Mais de uma/)
  const ag = setup([th('g', 'Leitora', 'running', { agent: 'antigravity' }), th('a', 'Autora', 'running')])
  assert.throws(() => ag.send('g', 'Autora'), /só leitura/)
})

test('a thread waiting on the user keeps the message for after the answer', () => {
  const r = th('r', 'Revisora', 'running')
  const w = th('w', 'Esperando', 'waiting', { question: { text: 'Qual paleta?' } } as Partial<Thread>)
  const s = setup([r, w])
  const out = s.send('r', 'Esperando', 'leia qa/msg.txt')
  assert.match(out, /chega a ela logo depois/)
  assert.equal(w.state, 'waiting')
  assert.equal(w.question?.text, 'Qual paleta?')
  assert.equal(w.queued?.length, 1)
  assert.match(w.queued![0].text, /leia qa\/msg\.txt/)
  assert.equal(s.started.length, 0)
  assert.equal(s.p.messages.length, 1)
})

test('a pair out of messages tells the manager', () => {
  const a = th('a', 'Autora', 'running', { peers: { r: { title: 'Revisora', sent: 3 } } })
  const r = th('r', 'Revisora', 'running', { peers: { a: { title: 'Autora', sent: 3 } } })
  const s = setup([a, r])
  const heard: string[] = []
  s.host.manage = (_p, e) => heard.push(e.kind)
  assert.throws(() => s.send('r', 'Autora'), /Limite/)
  assert.deepEqual(heard, ['limit'])
})

test('the app gateway serves read_thread and message_thread', async () => {
  const a = th('a', 'Autora', 'done', { summary: 'fez o login', files: [{ path: 'src/a.ts', op: 'edit', at: '' }] })
  const r = th('r', 'Revisora', 'running')
  a.messages.push(msg('agent', 'Resposta final da autora'))
  const s = setup([a, r])
  const queue = { list: () => [{ threadId: 'a', worktree: '/w', branch: 'b', base: 'B0', head: 'H1', status: 'pending' }] } as unknown as ApplyQueue
  const call = appGateway(queue, s.host)
  const ref = { projectId: 'p', threadId: 'r' }
  const sig = new AbortController().signal
  const list = await call(ref, { id: 1, token: '', op: 'app', tool: 'read_thread', args: {} }, sig)
  assert.match(String(list), /“Autora”/)
  const one = String(await call(ref, { id: 2, token: '', op: 'app', tool: 'read_thread', args: { title: 'Autora' } }, sig))
  assert.match(one, /Resposta final da autora/)
  assert.match(one, /src\/a\.ts/)
  assert.match(one, /diff B0\.\.H1/)
  await assert.rejects(call(ref, { id: 3, token: '', op: 'app', tool: 'read_thread', args: { title: 'Nada Aqui' } }, sig), /Não achei/)
  const sent = await call(ref, { id: 4, token: '', op: 'app', tool: 'message_thread', args: { to: 'Autora', text: 'oi' } }, sig)
  assert.match(String(sent), /entregue/)
  assert.equal(s.started[0].id, 'a')
})

test('blockedBy follows the thread being waited for', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'queued', { after: { id: 'a', title: 'Autora' } })
  const s = setup([a, r])
  assert.equal(blockedBy(s.p, r), true)
  a.state = 'done'
  assert.equal(blockedBy(s.p, r), false)
  a.state = 'failed'
  assert.equal(blockedBy(s.p, r), false)
  assert.equal(blockedBy(s.p, a), false)
})

test('linkAfter links by title, refuses cycles and notes what it cannot resolve', () => {
  const a = th('a', 'Autora do login', 'queued')
  const r = th('r', 'Revisora do login', 'queued')
  const old = th('o', 'Thread antiga existente', 'running')
  const s = setup([old, a, r])
  const task = (title: string, after?: string) => ({ title, objective: '', agent: 'claude', effort: 'medium', after }) as PlannedTask
  assert.deepEqual(linkAfter(s.p, [task(a.title), task(r.title, 'Autora do login')], [a, r]), [])
  assert.equal(r.after?.id, 'a')
  assert.match(r.objective, /read_thread\("Autora do login"\)/)
  assert.match(r.messages[0].text, /só começa depois/)
  // a cycle: the author would wait for the reviewer who waits for her
  const cyc = linkAfter(s.p, [task(a.title, 'Revisora do login'), task(r.title)], [a, r])
  assert.match(cyc[0], /ciclo/)
  assert.equal(a.after, undefined)
  const miss = linkAfter(s.p, [task(a.title, 'Título que não existe')], [a])
  assert.match(miss[0], /não existe/)
  const older = th('n', 'Nova', 'queued')
  s.p.threads.push(older)
  assert.deepEqual(linkAfter(s.p, [task('Nova', 'Thread antiga existente')], [older]), [])
  assert.equal(older.after?.id, 'o')
})

test('the coordinator line shows who a thread waits for and talks to', () => {
  const a = th('a', 'Autora', 'running')
  const r = th('r', 'Revisora', 'queued', { after: { id: 'a', title: 'Autora' } })
  const s = setup([a, r])
  assert.match(threadLine(r, Date.now(), s.p.threads), /espera: "Autora"/)
  r.state = 'running'
  s.send('r', 'Autora')
  assert.match(threadLine(r, Date.now(), s.p.threads), new RegExp(`conversa com: "Autora" \\(1 de ${MAX_PEER_MESSAGES}\\)`))
})

test('peerText tells how to answer, or that the pair is out of messages', () => {
  assert.match(peerText('X', 'oi', 2), /message_thread/)
  assert.match(peerText('X', 'oi', 0), /PENDENTE/)
})

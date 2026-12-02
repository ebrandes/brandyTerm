import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Message, Project, Thread } from '../shared/types.ts'
import { MAX_PEER_MESSAGES, pairCount } from '../shared/thread-peer.ts'
import { findKnot, names, released } from '../shared/thread-knots.ts'
import { enqueueMessage } from './message-queue.ts'
import { MANAGER_HEAD, MANAGER_PER_HOUR, createManager, deliver, type ManagerHost } from './thread-manager.ts'
import { afterTurn, deliverToThread } from './thread-queue.ts'
import { managerPrompt, parseManagerPlan } from './thread-manager-prompt.ts'

let n = 0
const msg = (author: Message['author'], text: string, extra: Partial<Message> = {}) => ({ id: String(++n), author, time: '', text, ...extra }) as Message
const th = (id: string, title: string, state: Thread['state'], extra: Partial<Thread> = {}) =>
  ({ id, title, state, agent: 'claude', objective: `obj ${title}`, runAt: 't1', sessionId: 's', messages: [], todos: [], steps: [], createdAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z', ...extra }) as unknown as Thread

function setup(threads: Thread[], answer: string | null = null, enabled = true) {
  const p = { id: 'p', name: 'Demo', demo: false, threads, messages: [] as Message[], synthesized: [] as string[] } as unknown as Project
  const started: { id: string; text: string }[] = []
  const asked: string[] = []
  let pumps = 0
  const host: ManagerHost = {
    state: { projects: [p] },
    msg,
    sendToThread: (_q, id, text) => {
      const t = threads.find((x) => x.id === id)!
      if (t.state === 'running' || t.state === 'queued') enqueueMessage(t, { text })
      else started.push({ id, text })
    },
    pump: () => void pumps++,
    touch: () => {}
  }
  let clock = Date.parse('2026-12-02T12:00:00Z')
  const m = createManager(host, {
    enabled: () => enabled,
    ask: async (_p, prompt) => (asked.push(prompt), answer),
    now: () => clock
  })
  return { p, m, started, asked, pumps: () => pumps, tick: (ms: number) => (clock += ms) }
}

// the case from the user's screenshot: the reviewer waits on camera and scenes, the body waits on the reviewer
const reviewer = () => th('r', 'Revisor independente: personagens, corpo e cenários do ep.1', 'done', {
  pending: 'entrega da thread de câmera, resposta da thread de cenários e vereditos finais.'
})
const body = () => th('b', 'Ep.1: corpo, gestos e base do kit (pendências)', 'done', {
  pending: 'a resposta ao revisor com as capturas não foi enviada, porque a thread "Revisor independente: personagens, corpo e cenários do ep.1" espera uma resposta sua.'
})
const camera = () => th('c', 'Ep.1: câmera sem cortar rostos e mãos (rodada 14)', 'running')

test('names finds a thread by its title or the part after the prefix', () => {
  const c = camera()
  assert.equal(names('falta a entrega de "Ep.1: câmera sem cortar rostos e mãos (rodada 14)"', c), true)
  assert.equal(names('falta camera sem cortar rostos e maos (rodada 14)', c), true)
  assert.equal(names('falta a câmera', c), false)
})

test('findKnot sees threads waiting on each other, and only then', () => {
  const r = reviewer()
  const b = body()
  const knot = findKnot([r, b, camera()])
  assert.ok(knot)
  assert.deepEqual(knot.edges.map(([a, z]) => [a.id, z.id]), [['b', 'r']])
  // one waiting thread alone is an ordinary question for the user
  assert.equal(findKnot([r, camera()]), undefined)
  // two unrelated questions are not a knot either
  const q1 = th('x', 'Logo', 'done', { pending: 'escolher a cor do logo' })
  const q2 = th('y', 'Preço', 'done', { pending: 'definir o preço' })
  assert.equal(findKnot([q1, q2]), undefined)
  assert.equal(findKnot([r, b])!.signature, findKnot([r, b])!.signature)
})

test('released lists the threads that waited by name on one that just finished', () => {
  const c = camera()
  const r = th('r', 'Revisor', 'done', { pending: 'entrega de "Ep.1: câmera sem cortar rostos e mãos (rodada 14)"' })
  assert.deepEqual(released([c, r], c), [])
  c.state = 'done'
  assert.deepEqual(released([c, r], c).map((t) => t.id), ['r'])
  c.pending = 'ainda falta algo'
  assert.deepEqual(released([c, r], c), [])
})

test('a finished thread wakes the one that waited on it, once, at no model cost', async () => {
  const c = th('c', 'Ep.1: câmera sem cortar rostos e mãos (rodada 14)', 'done', { summary: 'rostos e mãos inteiros' })
  const r = th('r', 'Revisor', 'done', { pending: 'entrega de "Ep.1: câmera sem cortar rostos e mãos (rodada 14)"' })
  const s = setup([c, r])
  s.m.manage(s.p, { kind: 'finished', thread: c })
  s.m.manage(s.p, { kind: 'finished', thread: c })
  await s.m.idle()
  assert.equal(r.queued?.length, 1)
  assert.match(r.queued![0].text, /terminou\. Resumo dela: rostos e mãos inteiros/)
  assert.ok(r.queued![0].text.startsWith(MANAGER_HEAD))
  assert.equal(s.pumps(), 1)
  assert.equal(s.asked.length, 0)
  assert.match(s.p.messages[0].text, /^Gerente → “Revisor”/)
})

test('a knot asks the model once and applies its plan', async () => {
  const r = reviewer()
  const b = body()
  const scenes = th('s', 'Ep.1: cenários e paleta Zelva', 'waiting', { question: { text: 'Qual paleta Zelva?' } } as Partial<Thread>)
  const answer = JSON.stringify({
    note: 'O corpo já tem as capturas; repassei ao revisor.',
    messages: [
      { to: 'Revisor independente: personagens, corpo e cenários do ep.1', text: 'O corpo corrigiu os 5 pontos; capturas em qa/r14.' },
      { to: 'Ep.1: cenários e paleta Zelva', text: 'Leia qa/revisao-r14/msg-cenarios-zelva.txt do revisor.' },
      { to: 'Não existe', text: 'x' }
    ],
    extend: [],
    user: 'Responda a paleta Zelva na thread de cenários: isso destrava cenários e depois o revisor.'
  })
  const s = setup([r, b, scenes], `\`\`\`json\n${answer}\n\`\`\``)
  s.m.manage(s.p, { kind: 'finished', thread: b })
  s.m.manage(s.p, { kind: 'finished', thread: r })
  await s.m.idle()
  assert.equal(s.asked.length, 1)
  assert.match(s.asked[0], /espera “Revisor independente/)
  // the reviewer is done: it waits for room and the pump wakes it
  assert.equal(r.queued?.length, 1)
  // the scenes thread keeps its question; the message goes after the answer
  assert.equal(scenes.state, 'waiting')
  assert.equal(scenes.question?.text, 'Qual paleta Zelva?')
  assert.equal(scenes.queued?.length, 1)
  const note = s.p.messages.at(-1)!
  assert.match(note.text, /^Gerente de threads: O corpo já tem/)
  assert.match(note.text, /vai depois da sua resposta/)
  assert.match(note.text, /precisa de você:\*\* Responda a paleta/)
  assert.deepEqual(note.threads?.sort(), ['r', 's'])
})

test('the model is never called past the hourly budget, for demo projects or when turned off', async () => {
  const off = setup([reviewer(), body()], '{}', false)
  off.m.manage(off.p, { kind: 'finished', thread: off.p.threads[0] })
  assert.equal(off.asked.length, 0)
  const s = setup([], '{"note":"","messages":[],"extend":[],"user":""}')
  for (let i = 0; i < MANAGER_PER_HOUR + 2; i++) {
    const t = th(`t${i}`, `Thread ${i}`, 'running', { watch: { kind: 'loop', detail: 'loop', since: String(i) } } as Partial<Thread>)
    s.p.threads.push(t)
    s.m.manage(s.p, { kind: 'alert', thread: t })
    await s.m.idle()
  }
  assert.equal(s.asked.length, MANAGER_PER_HOUR)
  s.tick(3_600_001)
  const late = th('late', 'Tarde', 'running', { watch: { kind: 'loop', detail: 'loop', since: 'x' } } as Partial<Thread>)
  s.m.manage(s.p, { kind: 'alert', thread: late })
  await s.m.idle()
  assert.equal(s.asked.length, MANAGER_PER_HOUR + 1)
  // an empty plan writes nothing in the chat
  assert.equal(s.p.messages.length, 0)
  const demo = setup([reviewer(), body()], '{}')
  demo.p.demo = true
  demo.m.manage(demo.p, { kind: 'finished', thread: demo.p.threads[0] })
  assert.equal(demo.asked.length, 0)
})

test('extend gives a pair out of messages one more round trip, once', async () => {
  const a = th('a', 'Autora', 'done', { peers: { r: { title: 'Revisora', sent: 3 } } })
  const r = th('r', 'Revisora', 'running', { peers: { a: { title: 'Autora', sent: 3 } } })
  const s = setup([a, r], JSON.stringify({ note: 'falta pouco', messages: [], extend: [{ a: 'Autora', b: 'Revisora' }], user: '' }))
  s.m.manage(s.p, { kind: 'limit', from: r, to: a })
  await s.m.idle()
  assert.equal(pairCount(a, r), MAX_PEER_MESSAGES - 2)
  assert.match(s.p.messages[0].text, /mais uma rodada/)
  a.peers!.r.sent = 4
  const again = setup([a, r], JSON.stringify({ note: '', messages: [], extend: [{ a: 'Autora', b: 'Revisora' }], user: '' }))
  again.m.manage(again.p, { kind: 'limit', from: a, to: r })
  await again.m.idle()
  assert.equal(pairCount(a, r), MAX_PEER_MESSAGES + 1)
})

test('parseManagerPlan tolerates noise and drops what is incomplete', () => {
  assert.equal(parseManagerPlan('nada'), undefined)
  assert.equal(parseManagerPlan('{quebrado'), undefined)
  const plan = parseManagerPlan('Aqui: {"note":" ok ","messages":[{"to":"A","text":"t"},{"to":"","text":"x"},1,2,3,4,5],"extend":[{"a":"A"}],"user":3}')!
  assert.equal(plan.note, 'ok')
  assert.deepEqual(plan.messages, [{ to: 'A', text: 't' }])
  assert.deepEqual(plan.extend, [])
  assert.equal(plan.user, '')
})

test('managerPrompt lists the threads and the last words of the stuck ones', () => {
  const r = reviewer()
  r.messages.push(msg('agent', 'Precisa de você: colar na thread de cenários o texto de qa/msg.txt'))
  const s = setup([r, body(), th('old', 'Velha', 'done', { retired: { reason: 'discarded', at: '' } })])
  const text = managerPrompt(s.p, 'teste', [], Date.parse('2026-12-02T12:00:00Z'))
  assert.match(text, /Motivo desta chamada: teste/)
  assert.match(text, /colar na thread de cenários/)
  assert.doesNotMatch(text, /Velha/)
})

test('short titles name a thread only in quotes', () => {
  const t = th('x', 'Testes', 'done')
  assert.equal(names('faltam testes de integração', t), false)
  assert.equal(names('espera a thread "Testes" terminar', t), true)
  assert.equal(names('espera “Testes”', t), true)
})

test('a knot seen while a turn is in flight is looked at when it ends', async () => {
  const r = reviewer()
  const b = body()
  const s = setup([r, b], '{"note":"","messages":[],"extend":[],"user":""}')
  s.m.manage(s.p, { kind: 'finished', thread: b })
  // a third thread stops while the model is thinking: a fuller knot
  s.p.threads.push(th('z', 'Ep.1: cenários e paleta Zelva', 'done', { pending: 'resposta do "Revisor independente: personagens, corpo e cenários do ep.1"' }))
  s.m.manage(s.p, { kind: 'finished', thread: s.p.threads[2] })
  await s.m.idle()
  assert.equal(s.asked.length, 2)
  assert.match(s.asked[1], /3 threads paradas/)
})

test('a failed model call is tried again by the next event; a handled knot is not handled again after a restart', async () => {
  const s = setup([reviewer(), body()], null)
  s.m.manage(s.p, { kind: 'finished', thread: s.p.threads[0] })
  await s.m.idle()
  s.m.manage(s.p, { kind: 'finished', thread: s.p.threads[0] })
  await s.m.idle()
  assert.equal(s.asked.length, 2)
  assert.equal(s.p.managerKnot, undefined)
  const good = setup([reviewer(), body()], '{"note":"","messages":[],"extend":[],"user":""}')
  good.m.check(good.p)
  await good.m.idle()
  assert.ok(good.p.managerKnot)
  // a new app: same project, same knot
  const again = setup(good.p.threads, '{}')
  again.p.managerKnot = good.p.managerKnot
  again.m.check(again.p)
  await again.m.idle()
  assert.equal(again.asked.length, 0)
})

test('extend tells both threads they can write again', async () => {
  const a = th('a', 'Autora', 'done', { peers: { r: { title: 'Revisora', sent: 3 } } })
  const r = th('r', 'Revisora', 'running', { peers: { a: { title: 'Autora', sent: 3 } } })
  const s = setup([a, r], JSON.stringify({ note: 'falta pouco', messages: [], extend: [{ a: 'Autora', b: 'Revisora' }], user: '' }))
  s.m.manage(s.p, { kind: 'limit', from: r, to: a })
  await s.m.idle()
  assert.match(a.queued![0].text, /mais uma rodada de mensagens com a thread “Revisora”/)
  assert.match(r.queued![0].text, /com a thread “Autora”/)
  assert.equal(s.pumps(), 1)
})

test('a message held for a waiting thread goes in after the user answers', () => {
  const scenes = th('s', 'Ep.1: cenários', 'waiting', { question: { text: 'Qual paleta?' } } as Partial<Thread>)
  const s = setup([scenes])
  deliver({ state: { projects: [s.p] }, msg, sendToThread: () => {}, pump: () => {}, touch: () => {} }, s.p, scenes, 'Leia qa/msg.txt')
  const prompts: string[] = []
  // the answer starts a turn of its own; the held message stays in line
  deliverToThread(msg, s.p, scenes, 'a paleta fria', [], false, (prompt) => void prompts.push(prompt))
  assert.equal(scenes.queued?.length, 1)
  assert.doesNotMatch(prompts[0], /qa\/msg\.txt/)
  // at the end of that turn it goes in
  scenes.state = 'done'
  assert.equal(afterTurn(msg, s.p, scenes, (prompt) => void prompts.push(prompt)), true)
  assert.match(prompts[1], /qa\/msg\.txt/)
  assert.equal(scenes.queued, undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyPlan, type TurnHost } from './coordinator-turn.ts'
import { newThread } from './new-thread.ts'
import { parseOverride } from './router.ts'
import type { Plan } from './coordinator.ts'
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'

const empty = (reply: string): Plan => ({ reply, tasks: [], answers: [], ask: [], resume: [], forward: [], close: [], keep: [], memory: [] })
const task = (title: string) => ({ title, objective: `faça ${title}`, agent: 'claude' as const, effort: 'low' as const })
const two = (reply: string): Plan => ({ ...empty(reply), tasks: [task('Vozes'), task('Vídeo')] })

function setup(retry: Plan | { error: string } = empty('nada'), history: Message[] = []) {
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', threads: [], processes: [], messages: [...history], coordinator: {} } as unknown as Project
  const asked: string[] = []
  let pumps = 0
  let n = 0
  const msg: TurnHost['msg'] = (author, text, extra = {}) => ({ id: String(++n), author, time: new Date().toISOString(), text, ...extra })
  const host: TurnHost = {
    msg,
    askCoordinator: async (_p, prompt) => {
      asked.push(prompt)
      return 'error' in retry ? retry : { plan: retry }
    },
    sendToThread: () => {},
    askThread: () => '',
    createThread: (q, t, requestId, atts = []) => {
      const thread = newThread(t, requestId, atts, msg, false)
      q.threads.push(thread)
      return thread
    },
    route: async (tasks) => tasks,
    pump: () => void pumps++,
    remember: () => {}
  }
  const replies = () => p.messages.slice(history.length).filter((m) => m.author === 'coordinator')
  return { p, host, asked, replies, pumps: () => pumps }
}

const run = (s: ReturnType<typeof setup>, plan: Plan, said = 'verifique') => applyPlan(s.host, s.p, plan, { kind: 'none', text: said }, [])

test('"sim, 2 threads separadas" with a two-task plan opens both and links them to the reply', async () => {
  const s = setup()
  await run(s, two('Abri duas threads: vozes e vídeo.'), 'sim, 2 threads separadas')
  assert.equal(s.p.threads.length, 2)
  assert.equal(s.pumps(), 1)
  assert.equal(s.asked.length, 0)
  assert.deepEqual(s.replies()[0].threads, s.p.threads.map((t) => t.id))
})

test('a reply promising action without tasks is asked again, and only the second reaches the chat', async () => {
  const s = setup(two('Agora sim: duas threads.'))
  await run(s, empty('Abri duas threads: vozes e vídeo.'))
  assert.equal(s.asked.length, 1)
  assert.match(s.asked[0], /tasks/)
  assert.equal(s.p.threads.length, 2)
  assert.deepEqual(s.replies().map((m) => m.text), ['Agora sim: duas threads.'])
  assert.equal(s.replies()[0].threads?.length, 2)
})

test('stopped while the tasks were being routed: no thread opens', async () => {
  const s = setup()
  s.host.stopped = () => true
  await run(s, two('Abri duas threads: vozes e vídeo.'), 'sim, 2 threads separadas')
  assert.equal(s.p.threads.length, 0)
  assert.match(s.replies()[0].text, /Cancelado antes de abrir as threads\./)
})

test('when the second answer is still empty, the chat shows a warning', async () => {
  const s = setup(empty('Abri sim.'))
  await run(s, empty('Abri duas threads.'))
  assert.equal(s.asked.length, 1)
  assert.equal(s.p.threads.length, 0)
  assert.match(s.replies()[0].text, /Aviso:[\s\S]*Nada foi aberto: o coordenador disse que ia delegar e não devolveu tarefas\. Repita o pedido\./)
})

test('when the retry fails, the first reply is kept with the warning', async () => {
  const s = setup({ error: 'claude: caiu' })
  await run(s, empty('Abri duas threads.'))
  assert.match(s.replies()[0].text, /^Abri duas threads\.[\s\S]*Nada foi aberto/)
})

test('a "sim" to a proposed thread that comes back without tasks is not silent', async () => {
  const offer = { id: 'o', author: 'coordinator', time: '', text: 'Quer threads separadas para as vozes e o vídeo?' } as Message
  const s = setup(empty('Combinado.'), [offer])
  await run(s, empty('Perfeito, 2 threads separadas então.'), 'sim, 2 threads separadas')
  assert.equal(s.asked.length, 1)
  assert.match(s.replies()[0].text, /Nada foi aberto: você confirmou a proposta/)
})

test('a "sim" confirmed on the second try opens the threads', async () => {
  const offer = { id: 'o', author: 'coordinator', time: '', text: 'Quer threads separadas para as vozes e o vídeo?' } as Message
  const s = setup(two('Abertas.'), [offer])
  await run(s, empty('Combinado.'), 'sim')
  assert.equal(s.p.threads.length, 2)
})

test('an offer or a plain answer costs no second call', async () => {
  const s = setup()
  await run(s, empty('A versão é a 2.0. Se quiser, abro uma thread para atualizar.'))
  assert.equal(s.asked.length, 0)
  assert.doesNotMatch(s.replies()[0].text, /Aviso/)
})

/** the user typed the answer in the coordinator's composer; the thread named "Cores" waits for it */
async function answerTyped(plan: Partial<Plan>, atts: Attachment[] = [], title = 'Cores') {
  const old = { id: 'old', author: 'coordinator', time: '', text: 'Abri a thread.' } as Message
  const typed = { id: 'typed', author: 'user', time: '', text: 'azul' } as Message
  const s = setup(empty('nada'), [old, typed])
  s.p.threads.push({ id: 't1', title: 'Cores', state: 'waiting', question: { text: 'Qual cor?' }, messages: [] } as unknown as Thread)
  const sent: string[] = []
  s.host.sendToThread = (_p, id, text) => void sent.push(`${id}:${text}`)
  const whole = { ...empty('Repassei “azul” para a thread Cores.'), answers: [{ threadTitle: title, text: 'azul' }], ...plan }
  await applyPlan(s.host, s.p, whole, { kind: 'none', text: 'azul' }, atts, undefined, [typed])
  return { sent, chat: s.p.messages.map((m) => m.text) }
}

test('an answer typed in the coordinator reaches the thread and leaves its chat', async () => {
  const r = await answerTyped({})
  assert.deepEqual(r.sent, ['t1:azul'])
  assert.deepEqual(r.chat, ['Abri a thread.'])
})

test('a message that also asks for other work stays in the coordinator chat', async () => {
  const r = await answerTyped({ tasks: [task('Vídeo')] })
  assert.deepEqual(r.chat.slice(0, 2), ['Abri a thread.', 'azul'])
  assert.equal(r.chat.length, 3)
})

test('an answer that reached no thread stays, with its warning', async () => {
  const r = await answerTyped({}, [], 'Outra')
  assert.deepEqual(r.sent, [])
  assert.equal(r.chat.length, 3)
  assert.match(r.chat[2], /Resposta não repassada/)
})

test('a message with files stays: the answer to the thread does not carry them', async () => {
  const r = await answerTyped({}, [{ id: 'a' } as Attachment])
  assert.equal(r.chat.length, 3)
})

test('an answer outside the format says that nothing ran', async () => {
  const s = setup()
  await run(s, { ...empty('Abri duas threads.'), invalid: true })
  assert.equal(s.asked.length, 0)
  assert.match(s.replies()[0].text, /A resposta do coordenador veio fora do formato; nenhuma ação foi executada\./)
})

test('the correction retry asks with the same model and effort as the turn', async () => {
  const s = setup(empty('nada foi aberto'))
  const picks: unknown[] = []
  s.host.askCoordinator = async (_p, _prompt, pick) => (picks.push(pick), { plan: empty('nada foi aberto') })
  const route = parseOverride('!fable-high abra')
  await applyPlan(s.host, s.p, empty('Abri uma thread.'), route, [])
  assert.equal(picks.length, 1)
  assert.deepEqual(picks[0], (route as { pick: unknown }).pick)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildThreadPrompt, extractQuestion, extractReview } from './coordinator.ts'
import { ASK_RULE } from './ask-rule.ts'
import { REPLY_FORMAT } from './coordinator-rules.ts'
import type { Project } from '../shared/types.ts'

test('thread prompt mentions connectors', () => {
  for (const agent of ['claude', 'codex'] as const) {
    const p = buildThreadPrompt({ name: 'Demo' } as Project, 'obj', agent)
    assert.ok(
      p.includes('Serviços externos (Railway, GitHub e outros) ficam disponíveis pelas ferramentas list_connectors, connector_tools e call_connector; use só quando a tarefa precisar.')
    )
  }
})

import { buildPlanPrompt, buildSynthesisPrompt, parsePlan, PLAN_SCHEMA } from './coordinator.ts'
import type { Thread } from '../shared/types.ts'

const installed = new Map([['claude', ['sonnet']]]) as Parameters<typeof parsePlan>[2]

test('parsePlan reads resume entries and the thread a task replaces', () => {
  const plan = parsePlan(
    {
      reply: 'ok',
      tasks: [{ title: 'Nova', objective: 'o', agent: 'claude', effort: 'low', replaces: 'Antiga' }],
      resume: [{ threadTitle: 'Logs MCP', text: 'Continue.' }, { threadTitle: 'x', text: '  ' }, { text: 'sem título' }]
    },
    '',
    installed
  )
  assert.deepEqual(plan.resume, [{ threadTitle: 'Logs MCP', text: 'Continue.' }])
  assert.equal(plan.tasks[0].replaces, 'Antiga')
})

test('parsePlan without resume gives an empty list', () => {
  assert.deepEqual(parsePlan({ reply: 'ok', tasks: [] }, '', installed).resume, [])
})

test('parsePlan reads ask', () => {
  const plan = parsePlan({ reply: 'ok', tasks: [], ask: [{ threadTitle: 'Logs MCP', text: 'O que mudou?' }, { threadTitle: 'x', text: ' ' }] }, '', installed)
  assert.deepEqual(plan.ask, [{ threadTitle: 'Logs MCP', text: 'O que mudou?' }])
})

test('parsePlan without ask gives []', () => {
  assert.deepEqual(parsePlan({ reply: 'ok', tasks: [] }, '', installed).ask, [])
  assert.deepEqual(parsePlan(undefined, 'texto', installed).ask, [])
})

test('PLAN_SCHEMA has ask', () => {
  assert.ok('ask' in PLAN_SCHEMA.properties)
  assert.ok(!(PLAN_SCHEMA as { required?: string[] }).required?.includes('ask'))
})

test('buildPlanPrompt explains ask', () => {
  const p = buildPlanPrompt({ name: 'P', path: null, processes: [], threads: [], messages: [] } as unknown as Project, ['claude'], 'oi')
  assert.ok(p.includes('"ask": [{"threadTitle","text"}]'))
  assert.ok(p.includes('- Para saber detalhes do que uma thread fez ou decidiu (o resumo acima não basta), devolva em "ask" {threadTitle (exato), text (a pergunta)}; a thread responde e você recebe a resposta para responder ao usuário. Diga em "reply" que foi perguntar. Sem pergunta: ask=[].'))
})

const thread = (title: string, state: Thread['state'], extra: Partial<Thread> = {}) => ({ title, state, agent: 'claude', ...extra }) as Thread
const prompt = (threads: Thread[]) =>
  buildPlanPrompt({ name: 'P', path: null, processes: [], threads, messages: [] } as unknown as Project, ['claude'], 'continue as threads')

test('the plan prompt tells the coordinator to resume interrupted threads instead of opening new ones', () => {
  const p = prompt([thread('Logs MCP', 'interrupted')])
  assert.match(p, /"resume"/)
  assert.match(p, /- "Logs MCP" \(Claude, INTERROMPIDA/)
  assert.match(p, /continuar[\s\S]*"resume"[\s\S]*não crie/i)
})

test('the plan prompt keeps the full title and lists old interrupted threads past the recent ones', () => {
  const long = 'Logs de diagnóstico para conectores MCP, plugins, skills e a'
  const recent = Array.from({ length: 14 }, (_, i) => thread(`Feita ${i}`, 'done'))
  const p = prompt([thread(long, 'interrupted'), ...recent])
  assert.ok(p.includes(`"${long}"`))
  assert.ok(!p.includes('"Feita 0"'))
  assert.ok(p.includes('"Feita 13"'))
})

test('the plan prompt shows a retired thread as set aside, not as resumable', () => {
  const p = prompt([thread('Logs MCP', 'interrupted', { retired: { reason: 'superseded', by: 'n', byTitle: 'Logs MCP v2', at: 'x' } })])
  assert.match(p, /- "Logs MCP" \(Claude, substituída por "Logs MCP v2"\)/)
  assert.doesNotMatch(p, /"Logs MCP" \(Claude, INTERROMPIDA/)
})

test('extractQuestion puts the starred option first and flags it', () => {
  const q = extractQuestion('feito.\nPERGUNTA: Qual caminho?\nOPCOES: só patch | *aplicar + todos | nada')
  assert.deepEqual(q, { text: 'Qual caminho?', options: ['aplicar + todos', 'só patch', 'nada'], recommended: true })
})

test('extractQuestion without a marker keeps order and has no recommendation', () => {
  assert.deepEqual(extractQuestion('PERGUNTA: Sim?\nOPCOES: sim | não'), { text: 'Sim?', options: ['sim', 'não'] })
  assert.deepEqual(extractQuestion('PERGUNTA: Qual nome?'), { text: 'Qual nome?', options: undefined })
})

test('thread prompt asks to mark the recommended option with *', () => {
  const p = buildThreadPrompt({ name: 'Demo' } as Project, 'obj', 'claude')
  assert.ok(p.includes('"OPCOES: *a | b | c"'))
})

test('parsePlan keeps a valid tier and drops an unknown one', () => {
  const task = { title: 'T', objective: 'o', agent: 'claude', effort: 'low' }
  const plan = parsePlan({ reply: 'ok', tasks: [{ ...task, tier: 'pesado' }, { ...task, tier: 'enorme' }, task] }, '', installed)
  assert.deepEqual(plan.tasks.map((t) => t.tier), ['pesado', undefined, undefined])
})

test('PLAN_SCHEMA has the task tier', () => {
  assert.deepEqual(PLAN_SCHEMA.properties.tasks.items.properties.tier.enum, ['leve', 'padrao', 'pesado'])
})

test('the plan prompt asks for a tier, lower when in doubt, and keeps the effort guidance', () => {
  const p = buildPlanPrompt({ name: 'Demo', path: '/tmp/demo', threads: [], processes: [], messages: [] } as unknown as Project, ['claude'], 'oi')
  assert.ok(p.includes('"tier"'))
  assert.ok(p.includes('Na dúvida, o nível de baixo'))
  assert.ok(p.includes('effort: low | medium | high'))
  assert.ok(p.includes('sem ditar passos nem arquivos'))
})

test('prompts send applying a worktree to the queue instead of asking whether threads are running', () => {
  const project = { name: 'Demo', path: '', threads: [], processes: [], messages: [] } as unknown as Project
  for (const p of [buildThreadPrompt(project, 'obj', 'codex'), buildPlanPrompt(project, ['claude'], 'oi')]) {
    assert.match(p, /queue_apply/)
    assert.match(p, /edit(e|ar) direto na pasta do projeto/)
    assert.match(p, /src\/main, src\/preload, src\/shared, package\.json/)
    assert.match(p, /reinicia o app/)
    assert.match(p, /[Nn]unca (pergunte ao usuário se há threads rodando|peça ao usuário para confirmar que não há threads rodando)/)
  }
})

test('the prompts keep a promise from standing in for an action', () => {
  const project = { name: 'Demo', path: '', threads: [], processes: [], messages: [] } as unknown as Project
  assert.match(buildThreadPrompt(project, 'obj', 'codex'), /chame open_thread[\s\S]*nunca peça ao usuário para abrir uma thread/)
  assert.match(buildPlanPrompt(project, ['claude'], 'oi'), /Nunca prometa abrir algo depois[\s\S]*viram tasks neste turno/)
  assert.match(buildSynthesisPrompt([], null), /Esta síntese não executa nada/)
  assert.equal(parsePlan(undefined, 'texto', installed).invalid, true)
  assert.equal(parsePlan({ reply: 'ok', tasks: [] }, '', installed).invalid, undefined)
})

const LABELS = ['**O que mudou:**', '**Onde:**', '**Verificado:**', '**Falta:**', '**Precisa de você:**', '**Próximo passo:**']
const inOrder = (text: string, parts: string[]) => {
  const at = parts.map((p) => text.indexOf(p))
  for (const [i, part] of parts.entries()) assert.ok(at[i] >= 0 && (!i || at[i - 1] < at[i]), part)
}

test('every thread and the synthesis report with the same labels, for who only reads the coordinator', () => {
  const prompts = (['claude', 'codex', 'antigravity'] as const).map((agent) => buildThreadPrompt({ name: 'Demo' } as Project, 'obj', agent))
  for (const p of [...prompts, buildSynthesisPrompt([], null)]) {
    inOrder(p, LABELS)
    assert.match(p, /só (vai )?(lê|ler) o coordenador/)
    assert.match(p, /sem jargão interno, IDs/)
    // REPLY_FORMAT (shared with the coordinator's rules, unchanged) only illustrates what a bold label looks like
    assert.doesNotMatch(p.replace(REPLY_FORMAT, ''), /\*\*(Resultado|Evidências|Pendências|Pendente):/)
  }
  for (const p of prompts) {
    for (const part of [ASK_RULE, 'PENDENTE:', '"RESUMO: <o que mudou e se foi verificado, numa frase>"', 'não verificado']) assert.ok(p.includes(part), part)
  }
})

const finished = (title: string, text: string) => ({ title, agent: 'claude', state: 'done', resolved: true, messages: [{ author: 'agent', text }] }) as unknown as Thread

test('the synthesis cuts a long answer in the middle, keeping what changed and the closing lines', () => {
  const long = `- **O que mudou:** início\n${'x'.repeat(5000)}\nMEIO${'y'.repeat(200)}\n${'z'.repeat(3000)}\n- **Precisa de você:** testar\nRESUMO: fim`
  const p = buildSynthesisPrompt([finished('Longa', long)], null)
  assert.match(p, /### Longa[^\n]*\n- \*\*O que mudou:\*\* início/)
  assert.match(p, /\[…\][\s\S]*Precisa de você:\*\* testar\nRESUMO: fim/)
  assert.doesNotMatch(p, /MEIO/)
  assert.ok(p.length - buildSynthesisPrompt([finished('Longa', '')], null).length <= 2420)
  const short = `${'a'.repeat(2300)}\nRESUMO: fim`
  assert.ok(buildSynthesisPrompt([finished('Curta', short)], null).includes(short))
})

test('an antigravity thread is told it only reads, and ends like the others', () => {
  const p = buildThreadPrompt({ name: 'Demo' } as Project, 'obj', 'antigravity', 'x:skill')
  assert.match(p, /SÓ LEITURA/)
  assert.doesNotMatch(p, /queue_apply|open_thread|list_connectors|update_plan|TaskCreate|aprovação|x:skill/)
  for (const part of [ASK_RULE, 'PENDENTE:', 'RESUMO:', 'obj']) assert.ok(p.includes(part), part)
  assert.ok(buildThreadPrompt({ name: 'Demo' } as Project, 'obj', 'codex').includes('PENDENTE:'))
})

test('the coordinator hears about antigravity only when it is available', () => {
  const project = { name: 'P', path: null, processes: [], threads: [], messages: [] } as unknown as Project
  assert.match(buildPlanPrompt(project, ['claude', 'antigravity'], 'oi'), /use apenas quando o usuário pedir/)
  // the rules are the same for everyone; what changes is the list of available agents
  assert.doesNotMatch(buildPlanPrompt(project, ['claude'], 'oi'), /ids: [^)]*antigravity/)
  assert.match(buildPlanPrompt(project, ['claude', 'antigravity'], 'oi'), /ids: claude, antigravity/)
})

test('parsePlan reads forward and drops empty text', () => {
  const plan = parsePlan({ reply: 'ok', tasks: [], forward: [{ threadTitle: 'Login', text: 'e o logout' }, { threadTitle: 'x', text: ' ' }] }, '', installed)
  assert.deepEqual(plan.forward, [{ threadTitle: 'Login', text: 'e o logout' }])
})

test('parsePlan without forward gives []', () => {
  assert.deepEqual(parsePlan({ reply: 'ok', tasks: [] }, '', installed).forward, [])
  assert.deepEqual(parsePlan(undefined, 'texto', installed).forward, [])
})

test('PLAN_SCHEMA has an optional forward', () => {
  assert.ok('forward' in PLAN_SCHEMA.properties)
  assert.ok(!(PLAN_SCHEMA.required as string[]).includes('forward'))
})

test('the plan prompt sends a complement to the thread that already has the request', () => {
  const p = prompt([])
  assert.ok(p.includes('"forward": [{"threadTitle","text"}]'))
  assert.match(p, /completa, corrige ou detalha[^\n]*NÃO crie task[^\n]*"forward"/)
  assert.match(p, /assunto realmente diferente/)
})

const NOW = Date.parse('2026-01-01T12:00:00Z')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const lineOf = (t: Thread) =>
  buildPlanPrompt({ name: 'P', path: null, processes: [], threads: [t], messages: [] } as unknown as Project, ['claude'], 'oi', [], false, NOW)
    .split('\n')
    .find((l) => l.startsWith(`- "${t.title}"`))!

test('a thread still working is listed with its goal and age', () => {
  for (const state of ['running', 'queued'] as const) {
    const line = lineOf(thread('Login', state, { objective: 'arrumar o login\ndo painel ' + 'x'.repeat(400), createdAt: ago(3) }))
    assert.match(line, /objetivo: arrumar o login do painel/)
    assert.match(line, /criada há 3 min/)
    assert.ok(line.length < 320, String(line.length))
  }
  assert.doesNotMatch(lineOf(thread('Login', 'running', { objective: 'o', createdAt: ago(45) })), /criada há/)
})

test('only a thread finished a short while after being asked keeps its goal in the list', () => {
  assert.match(lineOf(thread('Login', 'done', { objective: 'arrumar', createdAt: ago(5), summary: 'feito' })), /feito.*objetivo: arrumar.*criada há 5 min/)
  assert.doesNotMatch(lineOf(thread('Login', 'done', { objective: 'arrumar', createdAt: ago(90) })), /objetivo|criada há/)
})

test('each agent that keeps a plan is told to reopen a step it goes back to, and to number the laps', () => {
  const prompt = (agent: 'claude' | 'codex' | 'antigravity') => buildThreadPrompt({ name: 'Demo' } as Project, 'obj', agent)
  assert.match(prompt('claude'), /reabra-a com TaskUpdate.*"\(volta N\/M\)"/)
  assert.match(prompt('codex'), /desmarque-a.*"\(volta N\/M\)"/)
  assert.doesNotMatch(prompt('antigravity'), /reabra-a|desmarque-a|volta N/)
})

test('parsePlan keeps at most four tasks, the parallel ceiling', () => {
  const tasks = Array.from({ length: 5 }, (_, i) => ({ title: `T${i}`, objective: `o${i}`, agent: 'claude' }))
  const plan = parsePlan({ reply: 'ok', tasks }, '', installed)
  assert.deepEqual(plan.tasks.map((t) => t.title), ['T0', 'T1', 'T2', 'T3'])
})

test('parsePlan keeps the task a task waits for; the rules and the thread prompt teach the peer tools', async () => {
  const plan = parsePlan({ reply: 'ok', tasks: [{ title: 'Revisora', objective: 'o', agent: 'claude', effort: 'low', after: ' Autora ' }, { title: 'B', objective: 'o', agent: 'claude', effort: 'low', after: 3 }] }, '', installed)
  assert.equal(plan.tasks[0].after, 'Autora')
  assert.equal(plan.tasks[1].after, undefined)
  const { COORDINATOR_RULES } = await import('./coordinator-rules.ts')
  for (const word of ['message_thread', 'read_thread', '"after"']) assert.ok(COORDINATOR_RULES.includes(word), word)
  const prompt = buildThreadPrompt({ name: 'Demo' } as Project, 'obj', 'claude')
  assert.ok(prompt.includes('read_thread') && prompt.includes('message_thread'))
})

test('extractReview reads the CONFERIR line and ignores nothing', () => {
  assert.equal(extractReview('RESUMO: x\nCONFERIR: abrir o app e ver a lista'), 'abrir o app e ver a lista')
  assert.equal(extractReview('CONFERIR: nada'), undefined)
  assert.equal(extractReview('sem a linha'), undefined)
  assert.equal(extractReview(`CONFERIR: ${'a'.repeat(300)}`)!.length, 240)
})

test('thread prompt keeps PENDENTE for blockers and sends checking to CONFERIR', () => {
  const p = buildThreadPrompt({ name: 'Demo' } as Project, 'obj', 'claude')
  assert.match(p, /CONFERIR:/)
  assert.match(p, /só para bloqueio real/)
})

test('parsePlan reads close and keep, absent gives empty lists', () => {
  const plan = parsePlan(
    { reply: 'r', close: [{ threadTitle: 'A', text: 'olhar X' }], keep: [{ threadTitle: 'B', text: 'falta acesso' }] },
    '',
    installed
  )
  assert.deepEqual(plan.close, [{ threadTitle: 'A', text: 'olhar X' }])
  assert.deepEqual(plan.keep, [{ threadTitle: 'B', text: 'falta acesso' }])
  const bare = parsePlan({ reply: 'r' }, '', installed)
  assert.deepEqual([bare.close, bare.keep], [[], []])
  assert.ok(PLAN_SCHEMA.properties.close && PLAN_SCHEMA.properties.keep)
})

test('synthesis prompt asks close/keep only when a thread is pending', () => {
  const mk = (extra: Partial<Thread>): Thread =>
    ({ id: 't', title: 'Uma', agent: 'claude', state: 'done', messages: [], ...extra }) as unknown as Thread
  const withPending = buildSynthesisPrompt([mk({ pending: 'testar no app', review: 'abrir a tela' })])
  assert.ok(withPending.includes('"close"') && withPending.includes('"keep"'))
  assert.ok(withPending.includes('CONFERIR: abrir a tela'))
  const without = buildSynthesisPrompt([mk({})])
  assert.ok(!without.includes('"close"') && !without.includes('"keep"'))
})

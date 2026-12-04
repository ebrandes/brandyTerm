import { test } from 'node:test'
import assert from 'node:assert/strict'
import { threadLine } from './thread-status.ts'
import { applyClosings } from './thread-close.ts'
import { COORDINATOR_RULES } from './coordinator-rules.ts'
import type { Thread } from '../shared/types.ts'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const thread = (state: Thread['state'], extra: Partial<Thread> = {}) =>
  ({
    title: 'Pagamento', agent: 'claude', state, objective: 'Ligar o pagamento da loja', createdAt: '2026-11-29T09:00:00Z',
    todos: [], steps: [], messages: [], ...extra
  }) as unknown as Thread
const line = (state: Thread['state'], extra: Partial<Thread> = {}) => threadLine(thread(state, extra), NOW)
const todo = (text: string, status: 'pending' | 'in_progress' | 'completed') => ({ text, status })

test('a running thread says what it does now, what changed, what comes next and what it needs', () => {
  const l = line('running', {
    todos: [todo('Ler o código', 'completed'), todo('Criar a tela de pagamento', 'in_progress'), todo('Testar o fluxo', 'pending')],
    files: [{ path: 'src/checkout.ts', op: 'edit', at: 'x' }],
    approval: { id: 'a', tool: 'Bash', summary: 'npm install stripe', createdAt: 'x' }
  })
  assert.match(l, /^- "Pagamento" \(Claude, running\) · objetivo: Ligar o pagamento da loja/)
  assert.match(l, /fazendo agora: Criar a tela de pagamento/)
  assert.match(l, /já mudou: tarefas concluídas: Ler o código; arquivos alterados: src\/checkout\.ts/)
  assert.match(l, /a seguir: Testar o fluxo/)
  assert.match(l, /precisa de você: autorizar dentro da thread: npm install stripe/)
  assert.ok(!l.includes('\n'))
})

test('without a task list the last step, or else the note, says what is being done', () => {
  assert.match(line('running', { steps: ['Lendo a.ts', 'Rodando npm test'] }), /fazendo agora: Rodando npm test/)
  assert.match(line('running', { note: 'Iniciando…' }), /fazendo agora: Iniciando…/)
  assert.doesNotMatch(line('running'), /já mudou|a seguir|falta|precisa de você/)
})

test('queued and interrupted threads say why nothing is happening', () => {
  assert.match(line('queued'), /fazendo agora: nada, está na fila/)
  const l = line('interrupted', { note: 'Interrompida ao fechar o app.', todos: [todo('Testar', 'pending')] })
  assert.match(l, /INTERROMPIDA, pode ser retomada/)
  assert.match(l, /fazendo agora: nada\. Interrompida ao fechar o app\./)
  assert.match(l, /a seguir: Testar/)
  assert.match(line('failed', { note: 'limite de uso' }), /fazendo agora: nada\. limite de uso/)
})

test('a done thread says what changed and what is left, with the next step and the user part from its answer', () => {
  const answer = '- **Precisa de você:** testar no app.\n- **Próximo passo:** pedir o commit.\nRESUMO: tela pronta'
  const l = line('done', { summary: 'Tela pronta e testada.', pending: 'fazer o commit', messages: [{ author: 'agent', text: answer }] as Thread['messages'] })
  assert.match(l, /já mudou: Tela pronta e testada\./)
  assert.match(l, /a seguir: pedir o commit\./)
  assert.match(l, /falta: fazer o commit/)
  assert.match(l, /precisa de você: testar no app\./)
  assert.equal(line('done', { summary: 'Pronto.', resolved: true }), '- "Pagamento" (Claude, done) · já mudou: Pronto.')
})

test('a waiting thread comes with the question, what it was doing, why, and what each option leads to', () => {
  const l = line('waiting', {
    question: {
      text: 'Qual provedor?', context: 'Montava a cobrança.', why: 'Cada um cobra uma taxa.',
      options: ['Stripe', 'Pagar.me'], recommended: true, effects: ['aceita cartão de fora', 'tem boleto'],
      more: [{ text: 'Cobrar frete?', why: 'Muda o total.' }]
    },
    todos: [todo('Testar o fluxo', 'pending')]
  })
  assert.match(l, /AGUARDANDO O USUÁRIO\) · objetivo: Ligar o pagamento da loja/)
  assert.match(l, /fazendo agora: parada, esperando resposta\. Antes: Montava a cobrança\./)
  assert.match(l, /pergunta: Qual provedor\? \(por quê: Cada um cobra uma taxa\.\) \[opções: Stripe \(recomendada\) → aceita cartão de fora \| Pagar\.me → tem boleto\]/)
  assert.match(l, /pergunta: Cobrar frete\? \(por quê: Muda o total\.\)/)
  assert.match(l, /a seguir: Testar o fluxo/)
  assert.match(l, /precisa de você: responder/)
})

test('a question still being completed is not handed to the coordinator raw', () => {
  const l = line('waiting', { question: { text: 'Qual?', preparing: true } })
  assert.match(l, /preparando a pergunta/)
  assert.doesNotMatch(l, /Qual\?|precisa de você/)
})

test('long values are cut, so one thread never takes over the prompt', () => {
  const long = 'x'.repeat(2000)
  const l = line('running', {
    objective: long, note: long, pending: long,
    todos: [...Array.from({ length: 9 }, (_, i) => todo(`feita ${i} ${long}`, 'completed')), ...Array.from({ length: 9 }, (_, i) => todo(`resta ${i} ${long}`, 'pending'))]
  })
  assert.ok(l.length < 1800, String(l.length))
  assert.match(l, /feita 8/)
  assert.doesNotMatch(l, /feita 5|resta 3/)
})

test('the fixed rules tell the coordinator how to report each thread and how to relay a question', () => {
  const rules = COORDINATOR_RULES
  for (const label of ['**Fazendo agora:**', '**Já mudou:**', '**A seguir:**', '**Falta ou precisa de você:**']) assert.ok(rules.includes(label), label)
  assert.match(rules, /para cada thread[\s\S]*sem jargão interno/)
  assert.match(rules, /pergunta[\s\S]*qual thread[\s\S]*objetivo[\s\S]*por que[\s\S]*recomendada primeiro/)
})

test('a thread closed by the coordinator says it can be reopened and shows what to check', () => {
  const t = thread('done', { pending: 'falta revisar', resolved: false })
  applyClosings([t], { close: [{ threadTitle: 'Pagamento', text: 'conferir o volume' }], keep: [] })
  const l = threadLine(t, NOW)
  assert.match(l, /pode reabrir com forward/)
  assert.match(l, /conferir: conferir o volume/)
})

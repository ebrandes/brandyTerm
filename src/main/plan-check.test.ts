import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmsProposal, hasAction, promisesAction, unbacked } from './plan-check.ts'
import { synthesisText } from './synthesis.ts'
import type { Plan } from './coordinator.ts'

const empty = (reply: string): Plan => ({ reply, tasks: [], answers: [], ask: [], resume: [], forward: [], close: [], keep: [], memory: [] })

const PROMISES = [
  '**Próximo passo:** assim que as duas threads entregarem, eu abro a montagem da demo de ~2 min para você validar.',
  'Abri duas threads: uma para as vozes e outra para o vídeo.',
  'Ainda não. Disparei agora duas threads em paralelo.',
  'Vou separar em duas frentes que eu abro agora.',
  'Deleguei a verificação.',
  'Abri duas threads para não misturar as frentes.',
  'Criei uma thread para as vozes.',
  'Repassei o pedido à thread das vozes.',
  'Retomei a thread interrompida.',
  'Vou abrir duas threads, uma para cada frente.',
  'Abrindo duas threads agora.',
  'Fui perguntar à thread **"Deploy"**, que tem acesso ao servidor.',
  "I've started two threads for this.",
  "I'll open a thread to check it."
]

const NOT_PROMISES = [
  'Se quiser, abro uma thread para rodar essa verificação.',
  'Se quiser, abro uma thread para medir quanto de RAM o app usa hoje.',
  'Para ganhar agilidade, peça direto "divida em partes", e eu abro threads em paralelo sempre que as partes forem independentes.',
  'Se quiser, abro uma thread para fazer o vídeo completo EN a partir do piloto aprovado.',
  'Se quiser, abro uma thread só de leitura para contar as contas.',
  'A thread X já abriu o PR.',
  'Posso abrir uma thread se quiser.',
  'Quando você aprovar o piloto, eu abro a thread do vídeo.',
  'Não abri nenhuma thread.',
  'Ainda não vou abrir a thread do vídeo.',
  'Quer que eu abra duas threads?',
  'Mais cedo abri uma thread para isso, e ela terminou.',
  'O botão "Abri o app" fica na tela inicial.',
  'O app continua abrindo janelas duplicadas.',
  'A versão atual é a 2.0.'
]

test('promisesAction catches a reply that says it delegated or will start something', () => {
  for (const reply of PROMISES) assert.equal(promisesAction(reply), true, reply)
})

test('promisesAction leaves offers, third person and negations alone', () => {
  for (const reply of NOT_PROMISES) assert.equal(promisesAction(reply), false, reply)
})

test('unbacked only when every action list is empty', () => {
  const reply = 'Abri duas threads.'
  assert.equal(unbacked(empty(reply)), true)
  const entry = { threadTitle: 'A', text: 'x' }
  for (const key of ['answers', 'ask', 'resume', 'forward'] as const) {
    assert.equal(unbacked({ ...empty(reply), [key]: [entry] }), false, key)
  }
  const task = { title: 'T', objective: 'o', agent: 'claude' as const, effort: 'low' as const }
  assert.equal(hasAction({ ...empty(reply), tasks: [task] }), true)
})

test('a synthesis that promises to act says that nothing was opened', () => {
  assert.match(synthesisText(PROMISES[0]), /Nenhuma thread foi aberta por esta síntese; peça para eu abrir\./)
  assert.equal(synthesisText('**Próximo passo:** peça a montagem da demo.'), '**Próximo passo:** peça a montagem da demo.')
})

test('confirmsProposal: a short yes to an offer of threads', () => {
  const offer = 'Quer continuar em threads separadas para as vozes e para o vídeo?'
  for (const yes of ['sim', 'Sim, 2 threads separadas', 'pode seguir', 'isso, manda', 'yes']) assert.equal(confirmsProposal(yes, offer), true, yes)
  for (const other of ['não', 'sim, mas antes me explique o custo?', 'ok, obrigado', 'qual a versão?']) assert.equal(confirmsProposal(other, offer), false, other)
  assert.equal(confirmsProposal('sim', 'Se quiser, abro uma thread para medir a RAM.'), true)
  assert.equal(confirmsProposal('sim', 'A versão atual é a 2.0.'), false)
  assert.equal(confirmsProposal('sim', undefined), false)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectStall, IGNORED_MS, CYCLE_DISTINCT, CYCLE_WINDOW, EXPLORING_ACTIONS, EXPLORING_MS, isAlert, LOOP_REPEATS, NO_PROGRESS_MS, STALL_MS, type WatchInput } from './thread-watch.ts'

const now = 10_000_000
const healthy: WatchInput = { now, approval: false, aliveAt: now, progressAt: now, actions: 0, repeat: { label: '', count: 0 }, recent: 0, distinct: [] }
const kind = (over: Partial<WatchInput>) => detectStall({ ...healthy, ...over })?.kind

test('a run that signals and moves on is left alone', () => {
  assert.equal(kind({}), undefined)
})

test('silence from the agent, from the threshold on', () => {
  assert.equal(kind({ aliveAt: now - STALL_MS + 1 }), undefined)
  assert.equal(kind({ aliveAt: now - STALL_MS }), 'sem-sinal')
})

test('the same action repeated is a loop, and the warning names it', () => {
  assert.equal(kind({ repeat: { label: 'Read a.ts', count: LOOP_REPEATS - 1 } }), undefined)
  const found = detectStall({ ...healthy, repeat: { label: 'Read a.ts', count: LOOP_REPEATS } })!
  assert.equal(found.kind, 'loop')
  assert.ok(found.detail.includes('Read a.ts') && found.detail.includes(String(LOOP_REPEATS)))
})

const cycle = { progressAt: now - NO_PROGRESS_MS, actions: CYCLE_WINDOW, recent: CYCLE_WINDOW, distinct: ['Read a.ts', 'Bash npm test'] }

test('a few calls going round with nothing new for long is a loop, and the warning names them', () => {
  const found = detectStall({ ...healthy, ...cycle })!
  assert.equal(found.kind, 'loop')
  assert.equal(found.detail, `Possível loop: as últimas ${CYCLE_WINDOW} ações se repetem entre as mesmas 2, sem resultado diferente (Read a.ts; Bash npm test).`)
  assert.equal(kind({ ...cycle, progressAt: now - NO_PROGRESS_MS + 1 }), undefined)
  assert.equal(kind({ ...cycle, recent: CYCLE_WINDOW - 1 }), undefined)
  assert.equal(kind({ ...cycle, distinct: Array(CYCLE_DISTINCT + 1).fill('x') }), undefined)
})

test('long labels are cut in the cycle text', () => {
  const found = detectStall({ ...healthy, ...cycle, distinct: ['x'.repeat(200), 'y'] })!
  assert.ok(found.detail.length < 200 && found.detail.includes('…'))
})

test('many different actions for long are not a stall; after much longer they get a neutral note', () => {
  const varied = { recent: CYCLE_WINDOW, distinct: Array.from({ length: CYCLE_WINDOW }, (_, i) => `Read ${i}`) }
  assert.equal(kind({ ...varied, progressAt: now - EXPLORING_MS + 1, actions: 99 }), undefined)
  assert.equal(kind({ ...varied, progressAt: now - EXPLORING_MS, actions: EXPLORING_ACTIONS - 1 }), undefined)
  const found = detectStall({ ...healthy, ...varied, progressAt: now - EXPLORING_MS, actions: EXPLORING_ACTIONS })!
  assert.equal(found.kind, 'explorando')
  assert.equal(found.detail, `Há 30 min lendo e executando ações variadas, sem escrever texto nem mudar o plano (${EXPLORING_ACTIONS} ações). A thread segue ativa.`)
})

test('only the neutral note is not an alert', () => {
  assert.equal(isAlert('explorando'), false)
  for (const k of ['sem-sinal', 'loop', 'mensagem-ignorada'] as const) assert.equal(isAlert(k), true)
})

test('the stall text says what was seen', () => {
  const quiet = { aliveAt: now - STALL_MS }
  assert.equal(detectStall({ ...healthy, ...quiet })!.detail, 'Sem sinal do agente há 4 min: pode estar parada.')
  assert.equal(detectStall({ ...healthy, ...quiet, life: { active: false, work: false } })!.detail, 'Sem atividade há 4 min: nenhum sinal do agente e os processos dele estão parados.')
})

test('a user message waiting too long is reported as ignored', () => {
  assert.equal(kind({ queuedSince: now - IGNORED_MS }), undefined)
  assert.equal(kind({ queuedSince: now - IGNORED_MS - 1 }), 'mensagem-ignorada')
})

test('waiting for the approval of the user is never a stall', () => {
  assert.equal(kind({ approval: true, aliveAt: 0, queuedSince: 0, repeat: { label: 'x', count: 99 } }), undefined)
})

test('priority: silence, then loop, then the ignored message, then the cycle', () => {
  const all = { ...cycle, repeat: { label: 'x', count: LOOP_REPEATS }, queuedSince: 0 }
  assert.equal(kind({ ...all, aliveAt: 0 }), 'sem-sinal')
  assert.equal(kind(all), 'loop')
  assert.equal(kind({ ...all, repeat: { label: 'x', count: 1 } }), 'mensagem-ignorada')
  assert.equal(kind({ ...all, repeat: { label: 'x', count: 1 }, queuedSince: undefined }), 'loop')
})

test('a process showing signs of life is not "sem sinal"; one without them is', () => {
  assert.equal(kind({ aliveAt: now - STALL_MS, life: { active: true, work: false } }), undefined)
  assert.equal(kind({ aliveAt: now - STALL_MS, life: { active: false, work: false } }), 'sem-sinal')
})

test('with work behind the calls a loop takes three times as long to call, and progress is not asked for', () => {
  const life = { active: true, work: true }
  assert.equal(kind({ life, repeat: { label: 'x', count: LOOP_REPEATS * 3 - 1 } }), undefined)
  assert.equal(kind({ life, repeat: { label: 'x', count: LOOP_REPEATS * 3 } }), 'loop')
  assert.equal(kind({ ...cycle, life }), undefined)
})

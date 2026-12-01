import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Project, Thread } from '../shared/types.ts'
import { buildPlanPrompt, buildSynthesisPrompt, buildThreadPrompt } from './coordinator.ts'
import { COORDINATOR_RULES } from './coordinator-rules.ts'
import { compacted, holdStable, knowSession, resetSession, rotateSession, stableChanged } from './coordinator-memory.ts'
import { STABLE_UNCHANGED, addNotes, readMemory, stableBlock, writeMemory } from './memory.ts'
import { RECENT_KEEP } from './memory-parts.ts'
import { planPrompt } from './phases.ts'

const memory = (name: string) => `# Memória do projeto

## Projeto
- ${name}: app de teste

## Decisões
- usar SQLite

## Mapa
- fila do app em src/main/queue.ts
- ícones desenhados em design/icons

## Pendências
- revisar a fila no Windows

## Recente
- pedido sobre ${name}
`

function project(name: string, over: Partial<Project> = {}): Project {
  const path = mkdtempSync(join(tmpdir(), 'prefix-'))
  writeMemory(path, memory(name))
  return { id: path, name, path, threads: [], processes: [], messages: [], coordinator: { usage: {} }, ...over } as unknown as Project
}

const thread = { title: 'Corrigir login', agent: 'claude', state: 'done', objective: 'x', messages: [], createdAt: 0 } as unknown as Thread

test('the coordinator rules are the same first bytes for any project and state', () => {
  const a = buildPlanPrompt(project('Alfa'), ['claude'], 'oi')
  const b = buildPlanPrompt(project('Beta', { threads: [thread] }), ['claude', 'codex', 'antigravity'], 'outra', ['x:skill'], true)
  assert.ok(a.startsWith(COORDINATOR_RULES))
  assert.ok(b.startsWith(COORDINATOR_RULES))
  for (const state of ['Alfa', 'Beta', 'x:skill', 'Corrigir login', 'app de teste']) assert.ok(!COORDINATOR_RULES.includes(state))
  assert.ok(!buildPlanPrompt(project('Alfa'), ['claude'], 'oi', [], false, 0, { rules: false }).includes(COORDINATOR_RULES.slice(0, 200)))
})

test('the message goes from what changes least to what changes most', () => {
  const p = project('Alfa', { threads: [thread] })
  const out = buildPlanPrompt(p, ['claude'], 'faça X', ['x:skill'], false, 0, { rules: false })
  const order = ['Projeto: "Alfa"', 'x:skill', '## Decisões', '## Mapa', '## Pendências', '## Recente', 'Threads atuais:', 'Processos do projeto:', 'Mensagem do usuário:\nfaça X'].map((s) => out.indexOf(s))
  assert.deepEqual(order, [...order].sort((x, y) => x - y))
  assert.ok(order.every((i) => i >= 0))
  const resumed = buildPlanPrompt(p, ['claude'], 'faça X', [], false, 0, { rules: false, stable: false })
  assert.ok(resumed.includes(STABLE_UNCHANGED))
  assert.ok(!resumed.includes('usar SQLite'))
  assert.ok(resumed.includes('revisar a fila no Windows'))
})

test('the synthesis puts the stable memory before the threads and the changing part after', () => {
  const p = project('Alfa')
  const out = buildSynthesisPrompt([thread], p.path)
  const order = ['## Decisões', '### Corrigir login', '## Recente'].map((s) => out.indexOf(s))
  assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2])
  assert.ok(!buildSynthesisPrompt([thread], p.path, false).includes('usar SQLite'))
})

test('the stable memory goes once per session, and again when it changes', () => {
  const p = project('Alfa')
  const root = p.path!
  const turn = (sessionId: string) => {
    rotateSession(p, 'claude')
    const changed = stableChanged(p, root)
    const sent = stableBlock(root)
    Object.assign(p.coordinator, { agent: 'claude', sessionId })
    knowSession(p)
    holdStable(p, sent)
    return changed
  }
  assert.equal(turn('s1'), true)
  assert.equal(turn('s1'), false)
  addNotes(root, [{ section: 'Recente', text: 'outro pedido' }])
  assert.equal(turn('s1'), false)
  addNotes(root, [{ section: 'Decisões', text: 'usar Postgres' }])
  assert.equal(turn('s1'), true)
  compacted(p, 's1')
  assert.equal(stableChanged(p, root), true)
  turn('s1')
  resetSession(p)
  assert.equal(stableChanged(p, root), true)
})

test('a session this run did not open, or of another agent, is not resumed', () => {
  const p = project('Alfa')
  Object.assign(p.coordinator, { agent: 'claude', sessionId: 'old', turns: 2 })
  assert.equal(rotateSession(p, 'claude'), true)
  Object.assign(p.coordinator, { sessionId: 's2' })
  knowSession(p)
  assert.equal(rotateSession(p, 'claude'), false)
  assert.equal(rotateSession(p, 'codex'), true)
})

test('thread and plan prompts share everything up to the project, whatever the objective', () => {
  const a = project('Alfa')
  const b = project('Beta')
  const builders = [
    ...(['claude', 'codex', 'antigravity'] as const).map((agent) => (p: Project, o: string) => buildThreadPrompt(p, o, agent, 'x:skill')),
    (p: Project, o: string) => planPrompt(p, { objective: o } as Thread)
  ]
  for (const build of builders) {
    const one = build(a, 'consertar a fila')
    const two = build(b, 'redesenhar os ícones')
    const cut = one.indexOf('Projeto: "Alfa"')
    assert.ok(cut > 500)
    assert.equal(two.slice(0, cut), one.slice(0, cut))
    assert.ok(one.endsWith('Objetivo:\nconsertar a fila'))
  }
})

test('a thread gets only the memory tied to its objective', () => {
  const out = buildThreadPrompt(project('Alfa'), 'consertar a fila', 'claude')
  assert.match(out, /o restante está em \.brandyterm\/memoria\.md/)
  assert.match(out, /usar SQLite/)
  assert.match(out, /src\/main\/queue\.ts/)
  assert.doesNotMatch(out, /design\/icons|## Recente|pedido sobre/)
})

test('writing a note keeps only the newest Recente lines; reading changes nothing', () => {
  const root = project('Alfa').path!
  const many = Array.from({ length: RECENT_KEEP + 4 }, (_, i) => `- antigo ${i}`).join('\n')
  writeMemory(root, `## Recente\n${many}\n`)
  const before = readMemory(root)
  stableBlock(root)
  buildThreadPrompt({ name: 'x', path: root } as Project, 'antigo', 'claude')
  assert.equal(readMemory(root), before)
  const size = addNotes(root, [{ section: 'Recente', text: 'o mais novo' }])
  const lines = readMemory(root).split('\n').filter((l) => l.startsWith('- '))
  assert.equal(lines.length, RECENT_KEEP)
  assert.equal(lines.at(-1), '- o mais novo')
  assert.ok(Math.abs(size - readMemory(root).length) <= 1)
})

// Mede o tamanho dos prompts (coordenador e threads) e o prefixo comum entre dois estados.
// node scripts/prompt-size.ts [--memory <arquivo>]
// node scripts/prompt-size.ts --ledger <userData>/usage [--since <ISO>]
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPlanPrompt, buildSynthesisPrompt, buildThreadPrompt } from '../src/main/coordinator.ts'
import { execPrompt, planPrompt } from '../src/main/phases.ts'
import { reportPrompt } from '../src/main/thread-report-text.ts'
import type { AgentId, Project, Thread } from '../src/shared/types.ts'

const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? undefined : process.argv[i + 1]
}
/** estimate: Portuguese prose with code names averages about 3.5 chars per token */
const tokens = (chars: number) => Math.round(chars / 3.5)
const row = (label: string, chars: number) => console.log(`| ${label} | ${chars} | ${tokens(chars)} |`)

function ledger(dir: string, since = '') {
  const sums = new Map<string, { runs: number; input: number; cached: number }>()
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
      if (!line.trim()) continue
      const e = JSON.parse(line)
      if (e.ts < since || !(e.input + e.cached)) continue
      const key = `${e.kind} | ${e.agent}`
      const s = sums.get(key) ?? { runs: 0, input: 0, cached: 0 }
      sums.set(key, { runs: s.runs + 1, input: s.input + e.input, cached: s.cached + e.cached })
    }
  }
  console.log('| kind | agente | chamadas | input sem cache (média) | input total (média) | cache |')
  console.log('|---|---|---|---|---|---|')
  for (const [key, s] of [...sums].sort()) {
    const total = s.input + s.cached
    console.log(`| ${key} | ${s.runs} | ${Math.round(s.input / s.runs)} | ${Math.round(total / s.runs)} | ${((100 * s.cached) / total).toFixed(1)}% |`)
  }
}

const AGENTS: AgentId[] = ['claude', 'codex', 'antigravity']
const OBJECTIVE = 'Corrigir a fila de apply: o patch de uma worktree aplicado com threads rodando reinicia o app (apply-queue). Rodar os testes.'
const NOW = Date.parse('2026-11-28T12:00:00Z')

function fixed(name: string, root: string): Project {
  const states = ['done', 'running', 'queued', 'done', 'interrupted', 'failed']
  return {
    id: name, name, path: root,
    threads: states.map((state, i) => ({
      title: `${name}: thread ${i + 1}`, agent: i % 2 ? 'codex' : 'claude', state, createdAt: '2026-11-28T11:50:00Z',
      objective: `Investigar o item ${i + 1} e corrigir com testes. `.repeat(4),
      summary: `Item ${i + 1} resolvido e verificado com os testes do projeto.`
    })),
    processes: [
      { name: 'dev', command: 'npm run dev', state: 'running', ports: [5173] },
      { name: 'api', command: 'node server.js', state: 'stopped', ports: [] }
    ],
    messages: Array.from({ length: 10 }, (_, i) => ({ author: i % 2 ? 'coordinator' : 'user', text: `Mensagem ${i + 1} sobre o projeto e o estado das threads. `.repeat(3) }))
  } as unknown as Project
}

function project(name: string, memory: string): Project {
  const root = mkdtempSync(join(tmpdir(), 'prompt-size-'))
  mkdirSync(join(root, '.brandyterm'))
  writeFileSync(join(root, '.brandyterm', 'memoria.md'), memory)
  return fixed(name, root)
}

const commonPrefix = (a: string, b: string) => {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i
}

async function sizes(memoryFile: string) {
  const memory = readFileSync(memoryFile, 'utf8')
  const a = project('Alfa', memory)
  const b = project('Beta', '# Memória do projeto\n\n## Projeto\n- outro projeto\n\n## Recente\n- outra coisa\n')
  const skills = ['superpowers:systematic-debugging', 'superpowers:writing-plans', 'superpowers:requesting-code-review']
  const message = 'como estão as threads? corrija o que faltar'
  // the module does not exist before the change (this script also measures that tree): no system prompt then
  const rules: string = await import('../src/main/coordinator-rules.ts').then((m) => m.COORDINATOR_RULES, () => '')
  const build = (p: Project, agent: AgentId, fresh: boolean, av = AGENTS, sk = skills) => {
    const options = { rules: agent !== 'claude', stable: fresh }
    const call = buildPlanPrompt as (...x: unknown[]) => string
    const text = call(p, av, message, sk, fresh, NOW, options)
    return { system: agent === 'claude' ? rules : '', text }
  }
  console.log('| prompt | chars | tokens (~chars/3,5) |\n|---|---|---|')
  row('arquivo de memória usado', memory.length)
  for (const agent of AGENTS.slice(0, 2)) {
    const first = build(a, agent, true)
    const next = build(a, agent, false)
    row(`coordenador ${agent}: turno de sessão nova (system + mensagem)`, first.system.length + first.text.length)
    row(`coordenador ${agent}: turno retomado (só a mensagem nova)`, next.text.length)
    row(`coordenador ${agent}: 20 turnos, soma das mensagens novas + system 1x`, first.system.length + first.text.length + 19 * next.text.length)
    // each request carries the system prompt and every message so far (replies not counted)
    let history = 0
    let sent = 0
    for (let turn = 0; turn < 20; turn++) {
      history += (turn ? next : first).text.length
      sent += first.system.length + history
    }
    row(`coordenador ${agent}: 20 turnos, input reenviado com o histórico (total)`, sent)
    row(`coordenador ${agent}: média de input por turno na sessão de 20`, Math.round(sent / 20))
  }
  const reads = !buildThreadPrompt(a, OBJECTIVE, 'claude').includes('o restante está em')
  for (const agent of AGENTS) {
    const work = buildThreadPrompt(a, OBJECTIVE, agent)
    row(`thread ${agent}: prompt`, work.length)
    row(`thread ${agent}: prompt + memória que precisa ler`, work.length + (reads ? memory.length : 0))
  }
  const plan = planPrompt(a, { objective: OBJECTIVE } as Thread)
  row('fase de plano (claude): prompt', plan.length)
  row('fase de plano (claude): prompt + memória que precisa ler', plan.length + (reads ? memory.length : 0))

  row('execução de plano (claude): prompt sem o plano', execPrompt(a, { objective: OBJECTIVE, agent: 'claude' } as Thread).length)
  row('síntese: parte fixa (sem threads nem memória)', buildSynthesisPrompt([], null).length)
  // final answers as long as the real ones, and one far longer than usual
  const answered = [1400, 1800, 5000].map((size, i) => ({
    title: `Thread ${i + 1}`, agent: 'claude', state: 'done', resolved: true,
    messages: [{ text: `${'- Evidência: arquivo conferido e testes rodados.\n'.repeat(Math.ceil(size / 48)).slice(0, size)}\nRESUMO: pronto e verificado.` }]
  })) as unknown as Thread[]
  row('síntese: 3 threads (1400, 1800 e 5000 chars), sem memória', buildSynthesisPrompt(answered, null).length)
  for (const kind of ['curto', 'completo'] as const) row(`relatório ${kind}: prompt`, reportPrompt(kind).length)

  console.log('\n| prefixo comum entre dois estados diferentes | chars | tokens |\n|---|---|---|')
  for (const agent of AGENTS.slice(0, 2)) {
    const x = build(a, agent, true)
    const y = build(b, agent, true, ['claude', 'codex'], [])
    row(`coordenador ${agent}`, commonPrefix(x.system + x.text, y.system + y.text))
  }
  for (const agent of AGENTS) {
    row(`thread ${agent}`, commonPrefix(buildThreadPrompt(a, OBJECTIVE, agent), buildThreadPrompt(b, 'Trocar o ícone da barra lateral.', agent)))
  }
  row('fase de plano', commonPrefix(plan, planPrompt(b, { objective: 'Trocar o ícone da barra lateral.' } as Thread)))
  for (const p of [a, b]) if (p.path && existsSync(p.path)) rmSync(p.path, { recursive: true, force: true })
}

const dir = arg('--ledger')
if (dir) ledger(dir, arg('--since'))
else await sizes(arg('--memory') ?? join(import.meta.dirname, '..', '.brandyterm', 'memoria.md'))

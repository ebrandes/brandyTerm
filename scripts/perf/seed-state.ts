/**
 * Synthetic state for the performance runs: N projects, M threads each, K markdown
 * messages with code blocks. Never reads the user's real data.
 * Usage: node scripts/perf/seed-state.ts <out.json> [projects] [threads] [messages]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Message, Project, Thread, Usage } from '../../src/shared/types.ts'

export interface SeedSize {
  projects: number
  threads: number
  messages: number
}

/** the size a heavy day of use reaches: a few projects, tens of threads each, long conversations */
export const DEFAULT_SIZE: SeedSize = { projects: 4, threads: 30, messages: 40 }

/** messages of the long thread opened by the long list scenario */
export const LONG_MESSAGES = 600

const usage = (): Usage => ({ input: 12000, output: 3400, cached: 8000, costUsd: 0.12, measured: true })

export function markdown(i: number): string {
  return [
    `## Resultado ${i}`,
    'Revisei o módulo e ajustei o fluxo de **escrita em disco**; veja `src/main/store.ts` e os pontos abaixo.',
    '- item um com um [link](https://example.com)\n- item dois com `código` em linha\n- item três',
    '```ts\nexport function soma(lista: number[]): number {\n  return lista.reduce((a, b) => a + b, 0)\n}\n```',
    '| medida | antes | depois |\n| --- | --- | --- |\n| tempo | 120 ms | 40 ms |'
  ].join('\n\n')
}

function message(prefix: string, i: number, at: string): Message {
  const user = i % 3 === 0
  return {
    id: `${prefix}-m${i}`,
    author: user ? 'user' : 'agent',
    time: at.slice(11, 16),
    text: user ? `Pedido ${i}: confira o comportamento e rode os testes de novo.` : markdown(i)
  }
}

function thread(prefix: string, i: number, messages: number, now: number): Thread {
  const at = new Date(now - i * 60_000).toISOString()
  return {
    id: `${prefix}-t${i}`,
    requestId: `${prefix}-r${i}`,
    title: `Thread sintética ${i}`,
    objective: 'Medir o desempenho do app com conversas longas.',
    // resolved ones fold away in the panel; some stay waiting, like in real use
    state: i % 4 === 0 ? 'waiting' : 'done',
    agent: i % 5 === 0 ? 'codex' : 'claude',
    effort: 'medium',
    todos: [
      { text: 'Ler o código', status: 'completed' },
      { text: 'Medir', status: 'completed' }
    ],
    steps: Array.from({ length: 40 }, (_, s) => `Lendo src/main/arquivo-${s}.ts`),
    messages: Array.from({ length: messages }, (_, m) => message(`${prefix}-t${i}`, m, at)),
    summary: 'Resumo da thread sintética com o que foi feito e o que ficou pendente.',
    note: 'Concluída.',
    usage: usage(),
    createdAt: at,
    updatedAt: at
  }
}

export function syntheticState(root: string, size: SeedSize = DEFAULT_SIZE, now = Date.now()) {
  const projects: Project[] = Array.from({ length: size.projects }, (_, p) => {
    const prefix = `seed-p${p}`
    // at most 45 threads per project: beyond 50 the app archives them at startup
    const threads = Array.from({ length: Math.min(size.threads, 45) }, (_, i) => thread(prefix, i, size.messages, now))
    // the long list scenario opens this one
    if (p === 0) threads.unshift({ ...thread(prefix, 999, LONG_MESSAGES, now), state: 'waiting', title: 'Thread longa' })
    return {
      id: prefix,
      name: `Projeto sintético ${p + 1}`,
      path: join(root, `project-${p}`),
      demo: false,
      messages: Array.from({ length: size.messages }, (_, m) => message(`${prefix}-chat`, m, new Date(now).toISOString())),
      threads,
      coordinator: { usage: usage() },
      busy: false,
      synthesized: [],
      processes: []
    }
  })
  return { version: 1 as const, projects }
}

/** Writes the state file and the (empty) project folders next to it. Returns the JSON size. */
export function writeSeed(file: string, size: SeedSize = DEFAULT_SIZE): number {
  const state = syntheticState(dirname(file), size)
  mkdirSync(dirname(file), { recursive: true })
  for (const p of state.projects) mkdirSync(p.path!, { recursive: true })
  const json = JSON.stringify(state)
  writeFileSync(file, json, 'utf8')
  // like any start after the first: the agents detected last time are known
  const agents = ['claude', 'codex'].map((id) => ({ id, name: id, installed: true, note: 'sintético' }))
  writeFileSync(join(dirname(file), 'agents-cache.json'), JSON.stringify(agents), 'utf8')
  return json.length
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [out, projects, threads, messages] = process.argv.slice(2)
  if (!out) throw new Error('uso: node scripts/perf/seed-state.ts <saida.json> [projetos] [threads] [mensagens]')
  const chars = writeSeed(resolve(out), {
    projects: Number(projects ?? DEFAULT_SIZE.projects),
    threads: Number(threads ?? DEFAULT_SIZE.threads),
    messages: Number(messages ?? DEFAULT_SIZE.messages)
  })
  console.log(`${out}: ${(chars / 1e6).toFixed(2)} MB`)
}

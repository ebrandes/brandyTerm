// Synthetic load for BRANDY_PERF runs, in a throwaway instance only: adds a fake project with a copy of
// the largest history and N threads that stream events like running ones. No agent is started.
// BRANDY_PERF_LOAD=<threads>, BRANDY_PERF_LOAD_AFTER=<s>, BRANDY_PERF_HIDE_AFTER=<s> (hides for 30s),
// BRANDY_PERF_SHOTS=<s,s,...> (window screenshots into userData), BRANDY_PERF_QUIT_AFTER=<s>.
// With BRANDY_HIDDEN=1 (hidden.ts) the window never shows; hiding it then only holds the state pushes.
import { app, type BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Project, Thread } from '../shared/types.ts'
import type { AgentEvent } from './adapters/types.ts'
import type { Engine } from './engine.ts'
import { perfOn, perfMark } from './perf.ts'
import { applyThreadEvent } from './thread-events.ts'

const env = (name: string): number => Number(process.env[name] ?? 0)
/** each running thread reports an event this often */
const PER_THREAD_MS = 500
/** messages a synthetic thread keeps: the data stops growing, so a heap that keeps climbing is a leak */
const KEEP_MESSAGES = 40

function fakeProject(projects: Project[], threads: number): Project | null {
  const big = [...projects].sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0]
  // a typical thread of it, not the longest one: it is copied once per synthetic thread
  const bySize = [...(big?.threads ?? [])].sort((a, b) => a.messages.length - b.messages.length)
  const base = bySize[Math.floor(bySize.length / 2)]
  if (!big || !base) return null
  const path = join(app.getPath('userData'), 'perf-project')
  mkdirSync(path, { recursive: true })
  const copy = structuredClone(big)
  const fake: Thread[] = Array.from({ length: threads }, (_, i) => ({
    ...structuredClone(base), id: `perf-${i}`, title: `Carga sintética ${i + 1}`, state: 'cancelled' as const,
    approval: undefined, retired: undefined, resolved: false, steps: [], todos: [], sessionId: undefined
  }))
  return { ...copy, id: 'perf-load', name: 'perf (carga sintética)', path, demo: false, busy: false,
    archivedAt: undefined, threads: [...copy.threads, ...fake] }
}

/** what a working agent sends, in rough proportion: mostly tool activity, some text, a plan now and then */
function eventFor(tick: number): AgentEvent {
  const id = `tool-${tick}`
  const kind = tick % 10
  if (kind === 9) {
    return { kind: 'todos', items: [
      { text: 'Ler o código', status: 'completed' },
      { text: `Passo ${tick}`, status: 'in_progress' }
    ] }
  }
  if (kind === 8) return { kind: 'text', text: 'Analisando o resultado.' }
  if (kind % 2) return { kind: 'tool-end', id: `tool-${tick - 1}` }
  return { kind: 'activity', text: `Lendo src/main/arquivo-${tick}.ts`, id }
}

function stream(engine: Engine, project: Project, threads: Thread[]): void {
  const said = new Map<string, number>()
  let tick = 0
  setInterval(() => {
    const i = tick % threads.length
    const t = threads[i]
    // each thread walks its own sequence, so a tool that starts also ends
    const step = Math.floor(tick++ / threads.length)
    let changed = applyThreadEvent(project, t, eventFor(step))
    if (step % 20 === 19) {
      const n = (said.get(t.id) ?? 0) + 1
      said.set(t.id, n)
      const text = `Parcial **${n}**: ajustei \`store.ts\`.\n\n\`\`\`ts\nconst n = ${n}\n\`\`\``
      t.messages = [...t.messages, { id: `${t.id}-live-${n}`, author: 'agent' as const, time: '12:00', text }].slice(-KEEP_MESSAGES)
      t.updatedAt = new Date().toISOString()
      changed = true
    }
    if (changed) engine.touch()
  }, PER_THREAD_MS / threads.length)
}

export function startPerfLoad(engine: Engine, getWin: () => BrowserWindow | null): void {
  const n = env('BRANDY_PERF_LOAD')
  if (!perfOn || !process.env.BRANDY_USER_DATA) return
  const project = n ? fakeProject(engine.state.projects, n) : null
  if (project) {
    engine.state.projects.unshift(project)
    setTimeout(() => {
      perfMark('load.start')
      const threads = project.threads.filter((t) => t.id.startsWith('perf-'))
      for (const t of threads) Object.assign(t, { state: 'running', runAt: new Date().toISOString() })
      engine.touch()
      stream(engine, project, threads)
    }, env('BRANDY_PERF_LOAD_AFTER') * 1000)
  }
  const quit = env('BRANDY_PERF_QUIT_AFTER')
  if (quit) setTimeout(() => app.quit(), quit * 1000)
  const hide = env('BRANDY_PERF_HIDE_AFTER')
  if (hide) {
    setTimeout(() => { perfMark('window.hide'); getWin()?.hide() }, hide * 1000)
    setTimeout(() => { perfMark('window.show'); getWin()?.show() }, (hide + 30) * 1000)
  }
  for (const s of (process.env.BRANDY_PERF_SHOTS ?? '').split(',').map(Number).filter(Boolean)) {
    setTimeout(() => void getWin()?.webContents.capturePage().then((img) =>
      writeFileSync(join(app.getPath('userData'), `perf-shot-${s}.png`), img.toPNG())), s * 1000)
  }
}

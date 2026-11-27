// Synthetic load for BRANDY_PERF runs, in a throwaway instance only: adds a fake project with a copy of
// the largest history and N threads that report activity like running ones. No agent is started.
// BRANDY_PERF_LOAD=<threads>, BRANDY_PERF_LOAD_AFTER=<s>, BRANDY_PERF_HIDE_AFTER=<s> (hides for 30s),
// BRANDY_PERF_SHOTS=<s,s,...> (window screenshots into userData), BRANDY_PERF_QUIT_AFTER=<s>.
import { app, type BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Project, Thread } from '../shared/types.ts'
import type { Engine } from './engine.ts'
import { perfOn, perfMark } from './perf.ts'

const env = (name: string): number => Number(process.env[name] ?? 0)
const PER_THREAD_MS = 500

function fakeProject(projects: Project[], threads: number): Project | null {
  const big = [...projects].sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0]
  const base = big?.threads[0]
  if (!big || !base) return null
  const path = join(app.getPath('userData'), 'perf-project')
  mkdirSync(path, { recursive: true })
  const copy = structuredClone(big)
  const fake: Thread[] = Array.from({ length: threads }, (_, i) => ({
    ...structuredClone(base), id: `perf-${i}`, title: `Carga sintética ${i + 1}`, state: 'cancelled' as const,
    approval: undefined, retired: undefined, resolved: false, steps: [], todos: []
  }))
  return { ...copy, id: 'perf-load', name: 'perf (carga sintética)', path, demo: false, busy: false,
    archivedAt: undefined, threads: [...copy.threads, ...fake] }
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
      let tick = 0
      setInterval(() => {
        const t = threads[tick++ % threads.length]
        const now = new Date().toISOString()
        t.steps = [...t.steps, `Lendo arquivo ${tick}`].slice(-60)
        t.note = `Lendo arquivo ${tick}`
        t.updatedAt = now
        engine.touch()
      }, PER_THREAD_MS / threads.length)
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

// Performance counters, on only with BRANDY_PERF=1 (every call is a no-op otherwise).
// Writes one JSON line every 10s to <userData>/perf.log.
import { app, type BrowserWindow } from 'electron'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

export const perfOn = process.env.BRANDY_PERF === '1'

/** which probe the page runs (scripts/perf/run.ts); '1' only counts */
export const perfScenario = process.env.BRANDY_PERF_SCENARIO || '1'

type Counter = 'touch' | 'push' | 'pushMs' | 'pushBytes' | 'flush' | 'bytes' | 'flushMs'
let counts: Partial<Record<Counter, number>> = {}
const marks: Record<string, number> = {}
const lines: string[] = []
let file = ''
/** size of the last state written: stringifying it again just to measure would distort the numbers */
let stateChars = 0

function write(entry: object): void {
  lines.push(JSON.stringify({ t: Math.round(process.uptime()), ...entry }))
  if (!file) return
  appendFileSync(file, lines.splice(0).map((l) => l + '\n').join(''))
}

export function perfCount(name: Counter, n = 1): void {
  if (perfOn) counts[name] = (counts[name] ?? 0) + n
}

export function perfFlush(chars: number, ms: number): void {
  stateChars = chars
  perfCount('flush')
  perfCount('bytes', chars)
  perfCount('flushMs', ms)
}

/** wraps the state push: time spent in the main thread serializing it, and its approximate size */
export function perfPush(send: () => void): void {
  if (!perfOn) return send()
  const start = performance.now()
  send()
  perfCount('push')
  perfCount('pushMs', performance.now() - start)
  perfCount('pushBytes', stateChars)
}

/** ms since the process started */
export function perfMark(name: string): void {
  if (!perfOn || marks[name] !== undefined) return
  marks[name] = Math.round(process.uptime() * 1000)
  write({ mark: name, ms: marks[name] })
}

/** Switches the measuring instance needs before the app is ready. */
export function perfSwitches(): void {
  if (!perfOn) return
  app.commandLine.appendSwitch('enable-precise-memory-info')
  if (perfScenario === 'soak') app.commandLine.appendSwitch('js-flags', '--expose-gc')
}

export function startPerf(engine: { on: (e: 'change', f: () => void) => unknown }): void {
  if (!perfOn) return
  file = join(app.getPath('userData'), 'perf.log')
  engine.on('change', () => perfCount('touch'))
  app.getAppMetrics() // the first reading only starts the CPU window
  // how long the main thread is stuck: what delays IPC, terminals and the browser
  const loop = monitorEventLoopDelay({ resolution: 5 })
  loop.enable()
  let gc: (() => void) | undefined
  if (perfScenario === 'soak') {
    setFlagsFromString('--expose-gc')
    gc = runInNewContext('gc') as () => void
  }
  setInterval(() => {
    const procs = app.getAppMetrics().map((m) => ({
      type: m.type, cpu: Number(m.cpu.percentCPUUsage.toFixed(1)), rssKB: m.memory.workingSetSize
    }))
    gc?.()
    write({
      counts,
      stateBytes: stateChars,
      heapMB: process.memoryUsage().heapUsed / 1e6,
      loop: { p99: loop.percentile(99) / 1e6, max: loop.max / 1e6 },
      procs
    })
    loop.reset()
    counts = {}
  }, 10_000).unref()
}

/** keeps the renderer's "[perf]" console lines in the same file; a finished probe ends the run */
export function perfWindow(win: BrowserWindow): void {
  if (!perfOn) return
  win.webContents.on('console-message', (_e, _level, message) => {
    if (!message.startsWith('[perf] ')) return
    const data = JSON.parse(message.slice(7)) as { mark?: string; done?: boolean }
    if (data.mark) return perfMark(data.mark)
    write({ renderer: data })
    if (data.done) setTimeout(() => app.quit(), 500)
  })
}

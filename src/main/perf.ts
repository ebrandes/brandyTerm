// Performance counters, on only with BRANDY_PERF=1 (every call is a no-op otherwise).
// Writes one JSON line every 10s to <userData>/perf.log.
import { app, type BrowserWindow } from 'electron'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

export const perfOn = process.env.BRANDY_PERF === '1'

type Counter = 'touch' | 'push' | 'flush' | 'bytes' | 'flushMs'
let counts: Partial<Record<Counter, number>> = {}
const marks: Record<string, number> = {}
const lines: string[] = []
let file = ''

function write(entry: object): void {
  lines.push(JSON.stringify({ t: Math.round(process.uptime()), ...entry }))
  if (!file) return
  appendFileSync(file, lines.splice(0).map((l) => l + '\n').join(''))
}

export function perfCount(name: Counter, n = 1): void {
  if (perfOn) counts[name] = (counts[name] ?? 0) + n
}

export function perfFlush(chars: number, ms: number): void {
  perfCount('flush')
  perfCount('bytes', chars)
  perfCount('flushMs', Math.round(ms * 10) / 10)
}

/** ms since the process started */
export function perfMark(name: string): void {
  if (!perfOn || marks[name] !== undefined) return
  marks[name] = Math.round(process.uptime() * 1000)
  write({ mark: name, ms: marks[name] })
}

export function startPerf(engine: { state: unknown; on: (e: 'change', f: () => void) => unknown }): void {
  if (!perfOn) return
  file = join(app.getPath('userData'), 'perf.log')
  engine.on('change', () => perfCount('touch'))
  app.getAppMetrics() // the first reading only starts the CPU window
  setInterval(() => {
    const procs = app.getAppMetrics().map((m) => ({
      type: m.type, cpu: Number(m.cpu.percentCPUUsage.toFixed(1)), rssKB: m.memory.workingSetSize
    }))
    write({ counts, stateBytes: JSON.stringify(engine.state).length, procs })
    counts = {}
  }, 10_000).unref()
}

/** keeps the renderer's "[perf]" console lines in the same file */
export function perfWindow(win: BrowserWindow): void {
  if (!perfOn) return
  win.webContents.on('console-message', (_e, _level, message) => {
    if (message.startsWith('[perf] ')) write({ renderer: JSON.parse(message.slice(7)) })
  })
}

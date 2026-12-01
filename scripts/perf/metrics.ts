/** Turns the lines of one perf.log into samples per metric. In every metric, lower is better. */

export type Samples = Record<string, number[]>

interface Process {
  type: string
  cpu: number
  rssKB: number
}

export interface Line {
  t: number
  mark?: string
  ms?: number
  counts?: Record<string, number>
  stateBytes?: number
  heapMB?: number
  loop?: { p99: number; max: number }
  procs?: Process[]
  renderer?: {
    renders?: Record<string, number>
    longTasks?: { n: number; ms: number }
    heapMB?: number
    nodes?: number
    probe?: Record<string, unknown>
    error?: string
  }
}

export const parseLog = (text: string): Line[] =>
  text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line)

/** seconds between two samples */
const SAMPLE_S = 10
/** left out at the start: it still holds the startup itself */
const WARMUP_S = 15

/** least squares slope, per minute, of [seconds, value] points */
export function slopePerMin(points: [number, number][]): number {
  const n = points.length
  if (n < 3) return NaN
  const mx = points.reduce((a, p) => a + p[0], 0) / n
  const my = points.reduce((a, p) => a + p[1], 0) / n
  const num = points.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0)
  const den = points.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  return den ? (num / den) * 60 : NaN
}

function add(out: Samples, name: string, value: number | undefined): void {
  if (value !== undefined && Number.isFinite(value)) (out[name] ??= []).push(value)
}

function mainSample(out: Samples, l: Line): void {
  const c = l.counts!
  const procs = l.procs ?? []
  const of = (type: string) => procs.filter((p) => p.type === type)
  const sum = (list: Process[], key: 'cpu' | 'rssKB') => list.reduce((a, p) => a + p[key], 0)
  add(out, 'cpuMain%', sum(of('Browser'), 'cpu'))
  add(out, 'cpuRenderer%', sum(of('Tab'), 'cpu'))
  add(out, 'cpuTotal%', sum(procs, 'cpu'))
  add(out, 'rssMainMB', sum(of('Browser'), 'rssKB') / 1024)
  add(out, 'rssRendererMB', sum(of('Tab'), 'rssKB') / 1024)
  add(out, 'rssTotalMB', sum(procs, 'rssKB') / 1024)
  add(out, 'heapMainMB', l.heapMB)
  add(out, 'loopP99Ms', l.loop?.p99)
  add(out, 'loopMaxMs', l.loop?.max)
  add(out, 'ipcPushPerS', (c.push ?? 0) / SAMPLE_S)
  add(out, 'ipcMBPerS', (c.pushBytes ?? 0) / 1e6 / SAMPLE_S)
  add(out, 'ipcSendMsPerS', (c.pushMs ?? 0) / SAMPLE_S)
  if (c.push) add(out, 'ipcSendMsPerPush', c.pushMs / c.push)
  add(out, 'diskFlushPerMin', (c.flush ?? 0) * (60 / SAMPLE_S))
  add(out, 'diskMBPerS', (c.bytes ?? 0) / 1e6 / SAMPLE_S)
  add(out, 'diskBlockMsPerS', (c.flushMs ?? 0) / SAMPLE_S)
  if (c.flush) add(out, 'diskBlockMsPerFlush', c.flushMs / c.flush)
}

function rendererSample(out: Samples, r: NonNullable<Line['renderer']>): void {
  add(out, 'heapRendererMB', r.heapMB)
  add(out, 'domNodes', r.nodes)
  add(out, 'longTaskMsPerS', (r.longTasks?.ms ?? 0) / SAMPLE_S)
  add(out, 'messageRendersPerS', (r.renders?.MessageView ?? 0) / SAMPLE_S)
}

export function metricsFor(probe: string, lines: Line[]): Samples {
  const failed = lines.find((l) => l.renderer?.error)
  if (failed) throw new Error(failed.renderer!.error)
  const out: Samples = {}
  const mark = (name: string) => lines.find((l) => l.mark === name)?.ms
  if (probe === 'startup') {
    for (const l of lines) if (l.mark) add(out, `${l.mark}Ms`, l.ms)
    delete out.startMs
    return out
  }
  if (probe === 'typing' || probe === 'typing-load' || probe === 'longlist') {
    const result = lines.find((l) => l.renderer?.probe)?.renderer!.probe
    if (!result) throw new Error(`o cenário ${probe} não terminou`)
    for (const [key, value] of Object.entries(result)) {
      if (typeof value === 'number') add(out, key, value)
      else for (const [k, v] of Object.entries(value as Record<string, number>)) add(out, `${key}.${k}`, v)
    }
    return out
  }
  const loadAt = mark('load.start')
  const from = loadAt === undefined ? WARMUP_S : loadAt / 1000 + SAMPLE_S
  const kept = lines.filter((l) => l.t >= from)
  for (const l of kept) {
    if (l.counts) mainSample(out, l)
    else if (l.renderer?.heapMB !== undefined) rendererSample(out, l.renderer)
  }
  if (probe === 'soak') {
    // the first minute is the app settling under load
    const late = kept.filter((l) => l.t >= from + 60)
    const slope = (pick: (l: Line) => number | undefined) =>
      slopePerMin(late.flatMap((l) => (pick(l) === undefined ? [] : [[l.t, pick(l)!] as [number, number]])))
    add(out, 'heapMainSlopeMBPerMin', slope((l) => (l.counts ? l.heapMB : undefined)))
    add(out, 'heapRendererSlopeMBPerMin', slope((l) => l.renderer?.heapMB))
    add(out, 'domNodesSlopePerMin', slope((l) => l.renderer?.nodes))
  }
  return out
}

/**
 * Summarizes the runs of a scenario and compares two labels as a markdown table.
 * Usage: npm run perf:compare -- base r1
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Samples } from './metrics.ts'

export { metricsFor, parseLog, type Samples } from './metrics.ts'

export interface Summary {
  /** median across repetitions of each repetition's median */
  median: number
  /** 95th percentile of every sample of every repetition */
  p95: number
  /** each repetition's median: their spread is the noise */
  runs: number[]
}

export function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? NaN
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

const round = (n: number) => Math.round(n * 1000) / 1000

export function aggregate(runs: Samples[]): Record<string, Summary> {
  const names = [...new Set(runs.flatMap((r) => Object.keys(r)))]
  return Object.fromEntries(names.map((name) => {
    const having = runs.map((r) => r[name]).filter(Boolean)
    const values = having.map((v) => round(median(v)))
    return [name, { median: round(median(values)), p95: round(quantile(having.flat(), 0.95)), runs: values }]
  }))
}

/** a change counts when it passes 10% and the repetitions of the two sides do not overlap */
export function verdict(a: Summary, b: Summary): 'melhor' | 'pior' | '~' {
  const change = a.median ? (b.median - a.median) / Math.abs(a.median) : 0
  if (Math.abs(change) < 0.1) return '~'
  if (change < 0) return Math.max(...b.runs) < Math.min(...a.runs) ? 'melhor' : '~'
  return Math.min(...b.runs) > Math.max(...a.runs) ? 'pior' : '~'
}

type Result = { label: string; hidden?: boolean; scenarios: Record<string, Record<string, Summary>> }

const show = (n: number) => (Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2))

export function compare(a: Result, b: Result, only?: 'changed'): string {
  const rows = [`| cenário · métrica | ${a.label} | ${b.label} | Δ | |`, '| --- | ---: | ---: | ---: | --- |']
  for (const [scenario, metrics] of Object.entries(b.scenarios)) {
    for (const [name, after] of Object.entries(metrics)) {
      const before = a.scenarios[scenario]?.[name]
      if (!before) continue
      const v = verdict(before, after)
      if (only && v === '~') continue
      const delta = before.median ? `${(((after.median - before.median) / Math.abs(before.median)) * 100).toFixed(0)}%` : '—'
      rows.push(`| ${scenario} · ${name} | ${show(before.median)} | ${show(after.median)} | ${delta} | ${v} |`)
    }
  }
  return rows.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../docs/analise/perf-data')
  const args = process.argv.slice(2)
  const only = args.includes('--changed') ? 'changed' : undefined
  const [a, b] = args.filter((x) => !x.startsWith('--'))
  if (!a || !b) throw new Error('uso: npm run perf:compare -- <antes> <depois> [--changed]')
  const read = (label: string) => JSON.parse(readFileSync(join(dir, `${label}.json`), 'utf8')) as Result
  const [before, after] = [read(a), read(b)]
  if (!!before.hidden !== !!after.hidden) console.warn('aviso: uma medição foi escondida e a outra com janela; os tempos não se comparam')
  console.log(compare(before, after, only))
}

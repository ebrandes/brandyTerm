// Size and cost of the persisted state. Reads a COPY of brandyterm-state.json and writes only in a temp dir.
// Usage: node scripts/perf-bench.ts <path-to-state-copy>
import { mkdtempSync, readFileSync, renameSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Project } from '../src/shared/types.ts'

const file = process.argv[2]
if (!file) throw new Error('usage: node scripts/perf-bench.ts <state copy>')
const state = JSON.parse(readFileSync(file, 'utf8')) as { version: 1; projects: Project[] }
const size = (v: unknown) => Buffer.byteLength(JSON.stringify(v ?? null))
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`

console.log(`total: ${kb(size(state))}, ${state.projects.length} projects`)
state.projects.forEach((p, i) => {
  const threadMessages = p.threads.reduce((n, t) => n + t.messages.length, 0)
  const steps = p.threads.reduce((n, t) => n + size(t.steps), 0)
  console.log(
    `p${i}: ${kb(size(p))} | messages ${p.messages.length} = ${kb(size(p.messages))}` +
    ` | synthesized ${kb(size((p as { synthesized?: unknown }).synthesized))}` +
    ` | threads ${p.threads.length} = ${kb(size(p.threads))} (${threadMessages} msgs, steps ${kb(steps)})`
  )
})

function median(runs: number, f: () => void): string {
  const times = Array.from({ length: runs }, () => {
    const at = performance.now()
    f()
    return performance.now() - at
  }).sort((a, b) => a - b)
  return `${times[Math.floor(runs / 2)].toFixed(2)} ms`
}

const dir = mkdtempSync(join(tmpdir(), 'perf-bench-'))
const out = join(dir, 'state.json')
console.log(`JSON.stringify: ${median(51, () => void JSON.stringify(state))}`)
console.log(`structuredClone (~ one push): ${median(51, () => void structuredClone(state))}`)
console.log(`flush (stringify + write + 2 renames): ${median(51, () => {
  writeFileSync(`${out}.tmp`, JSON.stringify(state), 'utf8')
  if (existsSync(out)) renameSync(out, `${out}.bak`)
  renameSync(`${out}.tmp`, out)
})}`)
rmSync(dir, { recursive: true, force: true })

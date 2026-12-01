/**
 * Read-only: what another --autocompact window would have changed in a recorded Claude session.
 * Usage: node scripts/autocompact-cost.ts <session.jsonl> [window ...]
 *
 * It replays the context growth of each real call against a simulated trigger. The trigger keeps the
 * reserve the CLI showed at 120k, and a compaction goes back to the context measured after the real
 * ones. It is an estimate: fewer compactions would also mean fewer re-reads, which it does not count.
 */
import { readFileSync } from 'node:fs'

const BASE = 120_000
/** USD per million tokens, claude-sonnet-5-5; the session writes to the 1-hour cache (2x input) */
const PRICE = { read: 0.1, write: 4, output: 10 }
/** what one compaction writes as its summary (tokens) */
const SUMMARY = 8_000

const [file, ...args] = process.argv.slice(2)
if (!file) throw new Error('uso: node scripts/autocompact-cost.ts <sessao.jsonl> [janela ...]')
const windows = args.length ? args.map(Number) : [BASE, 160_000]

interface Call { ctx: number; read: number; write: number; output: number; first: boolean; unseen: number }
const calls: Call[] = []
const compactions: { pre: number; ms: number }[] = []
const seen = new Map<string, Call>()
let first = true
/** what entered the context after the last call and only shows in a compaction's size */
let unseen = 0
for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (!line.trim()) continue
  const o = JSON.parse(line)
  if (o.subtype === 'compact_boundary') {
    compactions.push({ pre: o.compactMetadata.preTokens, ms: o.compactMetadata.durationMs })
    first = true
    unseen += Math.max(0, o.compactMetadata.preTokens - (calls.at(-1)?.ctx ?? o.compactMetadata.preTokens))
  }
  const u = o.type === 'assistant' && !o.isSidechain ? o.message?.usage : undefined
  const read = u?.cache_read_input_tokens ?? 0
  const write = u?.cache_creation_input_tokens ?? 0
  const ctx = u ? u.input_tokens + read + write : 0
  if (!ctx) continue
  const known = seen.get(o.message.id)
  if (known) {
    known.output = u.output_tokens
    continue
  }
  const call = { ctx, read, write, output: u.output_tokens, first, unseen }
  first = false
  unseen = 0
  seen.set(o.message.id, call)
  calls.push(call)
}
if (!compactions.length || !calls.some((c, i) => i > 0 && c.first)) throw new Error(`sem compactação seguida de chamada nesta sessão (${calls.length} chamadas): a janela não muda nada nela`)

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const usd = (read: number, write: number, output: number) => (read * PRICE.read + write * PRICE.write + output * PRICE.output) / 1e6
const k = (n: number) => `${Math.round(n / 1000)}k`

const trigger = mean(compactions.map((c) => c.pre))
/** context right after a real compaction */
const floor = mean(calls.filter((c, i) => i > 0 && c.first).map((c) => c.ctx))
/** what the prefix cache still serves right after one */
const kept = mean(calls.filter((c, i) => i > 0 && c.first).map((c) => c.read))
const perCompaction = mean(compactions.map((c) => c.ms)) / 1000
// a session that compacted above the window did not run with it: its numbers say nothing here
if (trigger > BASE) throw new Error(`esta sessão compactou em ${k(trigger)}, acima de ${k(BASE)}: não rodou com a janela do app`)

console.log(`real: ${calls.length} chamadas, ${compactions.length} compactações em ${k(trigger)} (média), ${Math.round(sum(compactions.map((c) => c.ms)) / 1000)} s compactando`)
console.log(`real: contexto logo após compactar ${k(floor)}; cache lido ${k(sum(calls.map((c) => c.read)))}, escrito ${k(sum(calls.map((c) => c.write)))}`)

let reference: number | undefined
for (const window of windows) {
  const at = trigger + (window - BASE)
  let ctx = calls[0].ctx
  let read = 0
  let write = ctx
  let count = 0
  let peak = ctx
  let sizes = 0
  for (let i = 1; i < calls.length; i++) {
    // the jump right after a real compaction is not growth of the work
    const grew = calls[i].first ? calls[i].unseen : Math.max(0, calls[i].ctx - calls[i - 1].ctx)
    let fresh = grew
    ctx += grew
    if (ctx >= at) {
      count++
      read += ctx // the summarizing call reads the whole conversation
      ctx = floor
      fresh = floor - kept
    }
    read += ctx - fresh
    write += fresh
    sizes += ctx
    peak = Math.max(peak, ctx)
  }
  const cost = usd(read, write, sum(calls.map((c) => c.output)) + count * SUMMARY)
  reference ??= cost
  console.log(
    `janela ${k(window)}: dispara em ${k(at)}, folga ${k(at - floor)}, ${count} compactações (~${Math.round(count * perCompaction)} s), ` +
      `contexto médio ${k(sizes / (calls.length - 1))}, pico ${k(peak)}, lido ${k(read)}, escrito ${k(write)}, US$ ${cost.toFixed(2)} ` +
      `(${((cost / reference - 1) * 100).toFixed(0)}% sobre a primeira)`
  )
}

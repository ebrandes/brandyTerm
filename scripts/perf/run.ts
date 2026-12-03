/**
 * Reproducible performance run: builds once, then starts this folder's app in a throwaway
 * userData folder with synthetic data, once per scenario and repetition.
 * Usage: npm run perf -- --label base [--scenarios idle,load30] [--reps 3] [--soak-min 10] [--no-build] [--keep] [--show]
 * The window stays hidden unless --show.
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { cpus, loadavg, release, tmpdir, totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { electronBinary } from './electron-bin.ts'
import { writeSeed } from './seed-state.ts'
import { aggregate, metricsFor, parseLog, type Samples } from './summary.ts'


const root = join(dirname(fileURLToPath(import.meta.url)), '../..')

interface Scenario {
  /** probe the page runs */
  probe: string
  /** running synthetic threads */
  load?: number
  loadAfter?: number
  /** seconds; a probe that finishes quits earlier */
  quitAfter: number
}

const scenarios = (soakMin: number): Record<string, Scenario> => ({
  startup: { probe: 'startup', quitAfter: 12 },
  idle: { probe: 'idle', quitAfter: 75 },
  load5: { probe: 'load', load: 5, loadAfter: 10, quitAfter: 82 },
  load30: { probe: 'load', load: 30, loadAfter: 10, quitAfter: 82 },
  typing: { probe: 'typing', quitAfter: 150 },
  'typing-load': { probe: 'typing-load', load: 10, loadAfter: 5, quitAfter: 150 },
  longlist: { probe: 'longlist', quitAfter: 120 },
  soak: { probe: 'soak', load: 10, loadAfter: 10, quitAfter: soakMin * 60 + 15 }
})

function environment(s: Scenario, data: string, show: boolean): NodeJS.ProcessEnv {
  const env = { ...process.env }
  // a run started from inside the app must not inherit its switches
  for (const key of Object.keys(env)) if (key.startsWith('BRANDY_') || key.startsWith('ELECTRON_')) delete env[key]
  return {
    ...env,
    BRANDY_PERF: '1',
    BRANDY_HIDDEN: show ? '0' : '1',
    BRANDY_USER_DATA: data,
    BRANDY_PERF_SCENARIO: s.probe,
    BRANDY_PERF_LOAD: String(s.load ?? 0),
    BRANDY_PERF_LOAD_AFTER: String(s.loadAfter ?? 0),
    BRANDY_PERF_QUIT_AFTER: String(s.quitAfter)
  }
}

async function once(s: Scenario, keep: boolean, show: boolean): Promise<Samples> {
  // short path: the app opens a unix socket inside userData
  const data = mkdtempSync(join(process.platform === 'win32' ? tmpdir() : '/tmp', 'brandy-perf-'))
  writeSeed(join(data, 'brandyterm-state.json'))
  const child = spawn(electronBinary(root, !show), ['.'], { cwd: root, env: environment(s, data, show), stdio: 'ignore' })
  // only ever this process: the user's own app keeps running
  const stuck = setTimeout(() => child.kill('SIGKILL'), (s.quitAfter + 60) * 1000)
  await new Promise((resolve, reject) => child.on('exit', resolve).on('error', reject))
  clearTimeout(stuck)
  const log = join(data, 'perf.log')
  if (!existsSync(log)) throw new Error(`a instância não gerou ${log}`)
  const lines = parseLog(readFileSync(log, 'utf8'))
  if (keep) console.log(`  dados mantidos em ${data}`)
  else rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  return metricsFor(s.probe, lines)
}

const { values: args } = parseArgs({
  options: {
    label: { type: 'string' },
    scenarios: { type: 'string', default: 'startup,idle,load5,load30,typing,typing-load,longlist' },
    reps: { type: 'string', default: '3' },
    'soak-min': { type: 'string', default: '10' },
    'no-build': { type: 'boolean', default: false },
    keep: { type: 'boolean', default: false },
    show: { type: 'boolean', default: false }
  }
})
if (!args.label || !/^[\w.-]+$/.test(args.label)) throw new Error('informe --label <nome>')

if (!args['no-build']) execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' })

const all = scenarios(Number(args['soak-min']))
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
const out = join(root, 'docs/analise/perf-data', `${args.label}.json`)
// a label run again for a few scenarios keeps the others
const saved = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
const hidden = !args.show
if (saved && !!saved.hidden !== hidden) throw new Error(`${args.label} foi medido ${saved.hidden ? 'escondido' : 'com janela'}: use outro --label`)
const previous = saved?.scenarios ?? {}
const result = {
  label: args.label,
  date: new Date().toISOString(),
  hidden,
  commit: git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', 'src') ? '+local' : ''),
  machine: {
    cpu: cpus()[0].model, cores: cpus().length, memGB: Math.round(totalmem() / 2 ** 30),
    os: `${process.platform} ${release()}`, loadavg: loadavg().map((n) => Number(n.toFixed(1)))
  },
  scenarios: previous as Record<string, ReturnType<typeof aggregate>>
}

for (const name of args.scenarios!.split(',')) {
  const s = all[name]
  if (!s) throw new Error(`cenário desconhecido: ${name}`)
  const reps = name === 'soak' ? 1 : Number(args.reps)
  const runs: Samples[] = []
  for (let i = 0; i < reps; i++) {
    console.log(`${name} ${i + 1}/${reps}`)
    runs.push(await once(s, args.keep!, args.show!))
  }
  result.scenarios[name] = aggregate(runs)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(result, null, 1) + '\n')
}
console.log(out)

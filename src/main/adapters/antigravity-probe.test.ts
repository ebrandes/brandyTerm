import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { agyEnv, probeAgy, type AgyExec } from './antigravity-probe.ts'

test('the agy environment drops the API key and every ORCA_ variable, nothing else', () => {
  assert.deepEqual(agyEnv({ GEMINI_API_KEY: 'k', ORCA_PANE: '1', ORCA_TOKEN: 't', PATH: '/bin' }), { PATH: '/bin' })
})

test('the recorded /usage answer ran no model turn and counts as logged in', async () => {
  const usage = readFileSync(new URL('./fixtures/agy-usage.json', import.meta.url), 'utf8')
  assert.equal(JSON.parse(usage).usage.total_tokens, 0)
  const p = await probeAgy(async (_c, args) => (args.includes('--version') ? '1.5.18' : usage), cli)
  assert.equal(p.loggedIn, true)
})

const cli = { cmd: '/fake/agy', prefix: [] }

test('without agy it is not found', async () => {
  const p = await probeAgy(async () => { throw new Error('não deveria rodar') }, null)
  assert.deepEqual(p, { found: false, loggedIn: false, note: 'não instalado' })
})

test('version plus a successful /usage means logged in', async () => {
  const calls: string[][] = []
  let usageCwd = ''
  const exec: AgyExec = async (_cmd, args, o) => {
    calls.push(args)
    assert.equal(o.env.GEMINI_API_KEY, undefined)
    assert.equal(o.timeout, 15000)
    if (args.includes('--version')) return '1.5.18\n'
    if (args[0] === 'models') return 'Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\nclaude-opus-5-5-low\tClaude Opus 5.5 (Low)\n'
    usageCwd = o.cwd
    assert.deepEqual(readdirSync(o.cwd), [])
    return '{"status":"SUCCESS","num_turns":0}'
  }
  process.env.GEMINI_API_KEY = 'x'
  try {
    const p = await probeAgy(exec, cli)
    assert.deepEqual(p, { found: true, version: '1.5.18', loggedIn: true, note: 'login ativo', models: ['gemini-4-neon-high'] })
  } finally {
    delete process.env.GEMINI_API_KEY
  }
  assert.deepEqual(calls, [['--version'], ['-p', '/usage', '--output-format', 'json'], ['models']])
  assert.equal(existsSync(usageCwd), false, 'the throwaway folder is removed')
})

for (const [name, usage] of [
  ['fails', async () => { throw new Error('exit 1') }],
  ['reports an error status', async () => '{"status":"ERROR"}'],
  ['prints something that is not JSON', async () => 'please log in'],
  ['was answered by a model turn', async () => '{"status":"SUCCESS","num_turns":1}']
] as const) {
  test(`/usage that ${name} means no login`, async () => {
    const p = await probeAgy(async (_c, args) => (args.includes('--version') ? '1.5.18' : usage()), cli)
    assert.deepEqual(p, { found: true, version: '1.5.18', loggedIn: false, note: 'sem login: rode agy no terminal' })
  })
}

test('a models list that fails leaves the login and lists nothing', async () => {
  const p = await probeAgy(async (_c, args) => {
    if (args[0] === 'models') throw new Error('exit 1')
    return args.includes('--version') ? '1.5.18' : '{"status":"SUCCESS","num_turns":0}'
  }, cli)
  assert.deepEqual(p, { found: true, version: '1.5.18', loggedIn: true, note: 'login ativo' })
})

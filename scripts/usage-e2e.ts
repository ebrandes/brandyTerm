// End to end, offline: installs an example plugin the way the "+" button does, registers an example
// MCP server as a connector, then runs the real Claude and Codex CLIs against a scripted model on
// localhost. Everything lives in a temporary HOME / CLAUDE_CONFIG_DIR / CODEX_HOME: no login is
// read and the user's ~/.claude and ~/.codex are never touched.
//   npm run build && node scripts/usage-e2e.ts
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fakeModel, type Step } from './fixtures/usage/fake-model.ts'

const fixtures = resolve(import.meta.dirname, 'fixtures/usage')
const root = mkdtempSync(join(tmpdir(), 'usage-e2e-'))
const dirs = { home: join(root, 'home'), claude: join(root, 'claude'), codex: join(root, 'codex'), data: join(root, 'userData'), proj: join(root, 'proj') }
for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true })
// nothing of the session that launches this script (accounts, Code Mode, sockets) reaches the CLIs
for (const k of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC|OPENAI|CODEX)/.test(k)) delete process.env[k]

let plan: Step[] = []
let results: string[] = []
const model = await fakeModel((body, api) => {
  if (!body.tools?.length) return { text: 'ok' }
  const seen: unknown[] =
    api === 'anthropic'
      ? body.messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content.filter((b: any) => b.type === 'tool_result') : []))
      : (body.input ?? []).filter((i: any) => i.type === 'function_call_output')
  // what came back from each call, to prove the call ran: a skill's text arrives next to its result
  results = [JSON.stringify(api === 'anthropic' ? body.messages.slice(1) : seen)]
  return plan[seen.length] ?? { text: 'fim' }
})
Object.assign(process.env, {
  HOME: dirs.home, USERPROFILE: dirs.home, CLAUDE_CONFIG_DIR: dirs.claude, CODEX_HOME: dirs.codex,
  ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-fake', FAKE_KEY: 'fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
})
writeFileSync(join(dirs.codex, 'config.toml'), [
  'model = "gpt-5-codex"', 'model_provider = "fake"', '[model_providers.fake]', 'name = "fake"',
  `base_url = "${model.url}/v1"`, 'wire_api = "responses"', 'env_key = "FAKE_KEY"', '',
].join('\n'))

const { installAdded, listAdded } = await import('../src/main/plugin-add/store.ts')
const { bootConnectors } = await import('../src/main/connectors/boot.ts')
const { claudeAdapter } = await import('../src/main/adapters/claude.ts')
const { codexAdapter } = await import('../src/main/adapters/codex.ts')
const { setCodeMode } = await import('../src/main/adapters/claude-env.ts')

// 1. install, as the "+" button does; the plugin also declares an MCP server of its own
const staged = join(root, 'staged')
cpSync(join(fixtures, 'plugin'), staged, { recursive: true })
const server = join(fixtures, 'mcp-server.mjs')
const pluginMark = join(root, 'plugin-mcp.log')
writeFileSync(join(staged, '.mcp.json'), JSON.stringify({ mcpServers: { doplugin: { command: process.execPath, args: [server, pluginMark] } } }))
installAdded(dirs.data, { dir: staged, name: 'usage-fixture', kind: 'plugin', origin: 'scripts/fixtures/usage' }, new Set())
const plugin = listAdded(dirs.data)[0]

// 2. the connector, in the app's own hub and gateway socket
const thread: any = { id: 't1', steps: [] }
const project: any = { id: 'p1', path: dirs.proj, allowAll: false, threads: [thread] }
const asked: string[] = []
const engine: any = {
  state: { projects: [project] }, touch() {}, fail() {},
  approvals: { ask: async (_t: unknown, a: { tool: string }) => (asked.push(a.tool), 'allow'), releaseConnector() {} },
}
const connectors = await bootConnectors({
  engine, userData: dirs.data, runners: () => ({}) as never, autoConnect: false,
  cipher: { available: () => false, encrypt: (s) => s, decrypt: (s) => s },
})
const connectorMark = join(root, 'connector-mcp.log')
connectors.deps.store.add({
  name: 'fixture', description: 'MCP de exemplo', transport: 'stdio', command: process.execPath,
  args: [server, connectorMark], auth: { kind: 'none' }, enabled: true, trusted: true,
})
const marks = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : [])

// 3. real CLIs
async function scenario(name: string, agent: 'claude' | 'codex', steps: Step[], o: { codeMode?: boolean; allowAll?: boolean } = {}) {
  plan = steps
  results = []
  asked.length = 0
  rmSync(connectorMark, { force: true })
  project.allowAll = !!o.allowAll
  setCodeMode(() => !!o.codeMode)
  const from = model.requests.length
  const events: any[] = []
  const adapter = agent === 'claude' ? claudeAdapter : codexAdapter
  const run = adapter.run(
    { cwd: dirs.proj, prompt: 'use a skill e o conector', tools: 'work', allowAll: !!o.allowAll, thread: { projectId: 'p1', threadId: 't1' }, plugins: [plugin.dir] },
    (e) => events.push(e),
  )
  const timer = setTimeout(() => run.cancel(), 60_000)
  await run.done
  clearTimeout(timer)
  const requests = model.requests.slice(from)
  const all = JSON.stringify(requests)
  const offered: string[] = requests.flatMap((r) => (r.tools ?? []).flatMap((t: any) => (t.type === 'namespace' ? t.tools.map((x: any) => `${t.name}__${x.name}`) : [t.name ?? t.type])))
  const done = events.find((e) => e.kind === 'done')
  console.log(JSON.stringify({
    scenario: name,
    done: done ? { ok: done.ok, error: done.error?.slice(0, 200) } : 'sem fim',
    skillListedToModel: all.includes('codigo-de-teste'),
    skillTextReachedModel: results.join().includes('SKILL-LIMAO'),
    connectorResultReachedModel: results.join().includes('CODIGO-KIWI'),
    connectorServer: marks(connectorMark),
    pluginMcpStarted: marks(pluginMark).length > 0,
    pluginMcpOffered: offered.some((t) => t.includes('doplugin')),
    gatewayCallOffered: offered.some((t) => t.endsWith('call_connector')),
    codeModeScriptOffered: offered.includes('REPL'),
    approvalCards: asked.slice().map((t) => t.replace(/^mcp__[^_]+(?:-[^_]+)*__/, 'mcp__<id>__')),
    refusal: /user cancelled|requires approval|rejected|denied/i.exec(results.join())?.[0],
    activity: events.filter((e) => e.kind === 'activity').map((e) => e.text),
    uses: events.filter((e) => e.kind === 'use').map((e) => e.use),
  }, null, 1))
}

const claudeSteps: Step[] = [
  { tool: { name: 'Skill', input: { skill: 'usage-fixture:codigo-de-teste' } } },
  { tool: { name: 'mcp__brandy__call_connector', input: { name: 'fixture', tool: 'echo_code', args: {} } } },
]
const codexSteps: Step[] = [{ tool: { namespace: 'mcp__brandy', name: 'call_connector', input: { name: 'fixture', tool: 'echo_code', args: {} } } }]
const only = process.argv[2]
const all: [string, 'claude' | 'codex', Step[], { codeMode?: boolean; allowAll?: boolean }?][] = [
  ['claude, Code Mode desligado', 'claude', claudeSteps],
  ['claude, Code Mode ligado', 'claude', claudeSteps, { codeMode: true }],
  ['codex, sem permitir tudo', 'codex', codexSteps],
  ['codex, com permitir tudo', 'codex', codexSteps, { allowAll: true }],
]
try {
  for (const s of all) if (!only || s[0].startsWith(only)) await scenario(...s)
} finally {
  await connectors.stop()
  model.close()
  rmSync(root, { recursive: true, force: true })
}
process.exit(0)

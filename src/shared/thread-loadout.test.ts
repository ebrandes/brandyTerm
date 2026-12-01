// What a thread has at hand: the same rule the main process uses to load, read from the state.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadoutFor, type LoadoutSource } from './thread-loadout.ts'
import type { ConnectorView } from './connectors.ts'
import type { Project, Thread, UserPlugin } from './types.ts'

const plugin = (name: string, extra: Partial<UserPlugin> = {}): UserPlugin => ({
  id: `${name}@m`, name, scope: 'user', skills: 2, commands: 0, agents: 0, hooks: false, mcp: false, on: true, ...extra
})
const conn = (name: string, extra: Partial<ConnectorView> = {}) =>
  ({ id: name, name, enabled: true, status: 'conectado', ...extra }) as ConnectorView
const project = { id: 'p1', path: '/x/loja', demo: false } as Project
const claude = { agent: 'claude' } as Thread

const source = (extra: Partial<LoadoutSource> = {}): LoadoutSource => ({
  plugins: [
    { id: 'sp', name: 'superpowers', kind: 'plugin', dir: '/r/sp', note: '' },
    { id: 'cd', name: 'chrome-devtools-mcp', kind: 'mcp', dir: '/r/cd', note: '' },
    { id: 'rtk', name: 'RTK', kind: 'tool', dir: '/bin/rtk', note: '' },
    { id: 'sec', name: 'claude-security', kind: 'plugin', dir: '/r/sec', scanner: true, note: '' },
    { id: 'no', name: 'nao-instalado', kind: 'plugin', note: '' }
  ],
  userPlugins: { personal: { skills: 3, commands: 1, on: true }, list: [] },
  connectors: { list: [], logins: [] },
  ...extra
})
const names = (l: { name: string }[]) => l.map((x) => x.name)

test('claude gets the app plugins, never the tool or the scanner, plus what is on for threads', () => {
  const l = loadoutFor(source({ userPlugins: { personal: { skills: 3, commands: 1, on: true }, list: [
    plugin('ligado'), plugin('desligado', { on: false }),
    plugin('deste', { scope: 'project', project: 'loja' }), plugin('de-outro', { scope: 'project', project: 'blog' })
  ] } }), project, claude)!
  assert.deepEqual(names(l.plugins), ['superpowers', 'chrome-devtools-mcp', 'pessoal', 'ligado', 'deste'])
  assert.deepEqual(l.missing.map((m) => m.name), ['MCP do plugin chrome-devtools-mcp'])
})

test('a project list decides: personal and globally-on plugins outside it stay out, and a "+" one says why', () => {
  const l = loadoutFor(source({
    userPlugins: { personal: { skills: 3, commands: 1, on: true }, list: [plugin('novo', { added: true }), plugin('na-lista', { mcp: true, on: false })] },
    projectSkills: { p1: { hasList: true, missing: ['sumido@m'], rows: [
      { id: 'na-lista@m', name: 'na-lista', kind: 'plugin', hooks: false, skills: 4, commands: 0, agents: 0, on: true, installed: true, sempre: false },
      { id: 'skill-solta', name: 'skill-solta', kind: 'skill', hooks: false, skills: 1, commands: 0, agents: 0, on: true, installed: true, sempre: false },
      { id: 'sumido@m', name: 'sumido', kind: 'plugin', hooks: false, skills: 0, commands: 0, agents: 0, on: true, installed: false, sempre: false },
      { id: 'superpowers@m', name: 'superpowers', kind: 'plugin', hooks: false, skills: 0, commands: 0, agents: 0, on: true, installed: false, sempre: true },
      { id: 'novo@m', name: 'novo', kind: 'plugin', hooks: false, skills: 2, commands: 0, agents: 0, on: false, installed: true, sempre: false }
    ] } }
  }), project, claude)!
  assert.deepEqual(names(l.plugins), ['superpowers', 'chrome-devtools-mcp', 'na-lista', 'skill-solta'])
  assert.deepEqual(names(l.missing), ['sumido', 'novo', 'MCP do plugin chrome-devtools-mcp', 'MCP do plugin na-lista'])
  assert.match(l.missing[1].why, /fora da lista deste projeto/)
})

test('a list over an unreadable library also brings what was on before the list', () => {
  const l = loadoutFor(source({
    userPlugins: { personal: { skills: 3, commands: 1, on: true }, list: [plugin('ligado')] },
    projectSkills: { p1: { hasList: true, missing: [], aviso: 'sem biblioteca', rows: [] } }
  }), project, claude)!
  assert.deepEqual(names(l.plugins), ['superpowers', 'chrome-devtools-mcp', 'pessoal', 'ligado'])
})

test('a "+" install that is off says so when there is no list', () => {
  const l = loadoutFor(source({ userPlugins: { list: [plugin('novo', { added: true, on: false })] } }), project, claude)!
  assert.match(l.missing.find((m) => m.name === 'novo')!.why, /desligado/)
})

test('connectors follow enabled, project scope and a readable definition', () => {
  const l = loadoutFor(source({ connectors: { logins: [], list: [
    conn('Railway'), conn('Off', { enabled: false }), conn('Outro', { projects: ['/x/blog'] }),
    conn('Fora', { exceptProjects: ['/x/loja'] }), conn('Quebrado', { problem: 'sem comando' }), conn('Ads', { status: 'precisa de login' })
  ] } }), project, claude)!
  assert.deepEqual(l.connectors, [{ name: 'Railway', detail: '' }, { name: 'Ads', detail: 'pede login ao ser usado' }])
  assert.deepEqual(l.missing.find((m) => m.name === 'Quebrado'), { name: 'Quebrado', why: 'sem comando' })
})

test('codex has the connectors only; antigravity has nothing; both say it', () => {
  const s = source({ connectors: { logins: [], list: [conn('Railway')] } })
  const codex = loadoutFor(s, project, { agent: 'codex' } as Thread)!
  assert.deepEqual([codex.plugins, names(codex.connectors)], [[], ['Railway']])
  assert.match(codex.note!, /Codex não carrega plugins nem skills/)
  const anti = loadoutFor(s, project, { agent: 'antigravity' } as Thread)!
  assert.deepEqual([anti.plugins, anti.connectors, anti.missing], [[], [], []])
  assert.match(anti.note!, /Antigravity/)
})

test('nothing to say for a demo, a project without folder or another machine', () => {
  const s = source()
  assert.equal(loadoutFor(s, { ...project, demo: true }, claude), null)
  assert.equal(loadoutFor(s, { ...project, path: null }, claude), null)
  assert.equal(loadoutFor(s, { ...project, machine: { id: 'm', name: 'pc', os: 'win32', remote: true, online: true } } as unknown as Project, claude), null)
})

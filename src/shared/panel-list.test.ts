// The windows list what "Disponível nesta thread" lists, plus origin and a short description.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { panelList } from './panel-list.ts'
import type { LoadoutSource } from './thread-loadout.ts'
import type { ConnectorView } from './connectors.ts'
import type { Project, SlashCommand, UserPlugin } from './types.ts'

const user = (name: string, extra: Partial<UserPlugin> = {}): UserPlugin => ({
  id: `${name}@loja-oficial`, name, scope: 'user', skills: 1, commands: 0, agents: 0, hooks: false, mcp: false, on: true, ...extra
})
const conn = (name: string, extra: Partial<ConnectorView> = {}) =>
  ({ id: name, name, description: '', enabled: true, status: 'conectado', ...extra }) as ConnectorView
const project = { id: 'p1', path: '/x/loja', demo: false } as Project
const source = (extra: Partial<LoadoutSource> = {}): LoadoutSource => ({
  plugins: [{ id: 'superpowers', name: 'Superpowers', kind: 'plugin', dir: '/r/superpowers', note: 'Método de trabalho' }],
  userPlugins: {
    personal: { skills: 3, commands: 1, on: true },
    list: [
      user('da-loja', { description: 'Vem do marketplace' }),
      user('do-projeto', { scope: 'project', project: 'loja' }),
      user('posto', { id: 'posto@brandyterm', added: true })
    ]
  },
  connectors: { list: [], logins: [] },
  ...extra
})
const skill = (name: string, source: SlashCommand['source'] = 'plugin', description = ''): SlashCommand => ({ name, description, source, skill: true })
const brief = (l: { items: { name: string; origin: string }[] }) => l.items.map((i) => `${i.name} | ${i.origin}`)

test('plugins: each one with where it comes from and what it says about itself', () => {
  const l = panelList('plugins', source(), project, 'claude', [])
  assert.deepEqual(brief(l), [
    'Superpowers | do app', 'pessoal | pessoal', 'da-loja | marketplace loja-oficial', 'do-projeto | projeto', 'posto | pessoal'
  ])
  assert.equal(l.items[0].description, 'Método de trabalho')
  assert.equal(l.items[1].description, 'Skills e comandos de ~/.claude')
  assert.equal(l.items[2].description, 'Vem do marketplace')
  assert.equal(l.items[3].description, '1 skill', 'without a description, the loadout detail is shown')
})

test('plugins: library rows of the project list, and what stays out says why', () => {
  const row = { hooks: false, skills: 1, commands: 0, agents: 0, on: true, installed: true, sempre: false }
  const l = panelList('plugins', source({
    projectSkills: { p1: { hasList: true, missing: [], rows: [
      { ...row, id: 'solta', name: 'solta', kind: 'skill', description: 'Da biblioteca' },
      { ...row, id: 'outro@mercado#sub', name: 'outro', kind: 'plugin' },
      { ...row, id: 'sumido@m', name: 'sumido', kind: 'plugin', installed: false }
    ] } },
    connectors: { list: [conn('quebrado', { problem: 'sem token' })], logins: [] }
  }), project, 'claude', [])
  assert.deepEqual(brief(l), ['Superpowers | do app', 'solta | projeto', 'outro | marketplace mercado'])
  assert.equal(l.items[1].description, 'Da biblioteca')
  assert.deepEqual(l.missing.map((m) => m.name), ['sumido', 'posto'])
})

test('skills: only skills, as typed after "/", with the origin read from the prefix', () => {
  const l = panelList('skills', source(), project, 'claude', [
    { name: 'clear', description: '', source: 'app' },
    { name: 'superpowers:tdd', description: 'Teste antes', source: 'plugin', skill: true },
    skill('pessoal:graphify'),
    skill('da-loja:revisar'),
    skill('do-projeto:subir'),
    skill('projeto-0a1b2c3d4e5f:solta'),
    skill('local', 'project'),
    skill('desconhecido:x'),
    { name: 'superpowers:comando', description: '', source: 'plugin' }
  ])
  assert.deepEqual(brief(l), [
    '/da-loja:revisar | marketplace loja-oficial', '/desconhecido:x | plugin desconhecido', '/do-projeto:subir | projeto',
    '/local | projeto', '/pessoal:graphify | pessoal', '/projeto-0a1b2c3d4e5f:solta | projeto', '/superpowers:tdd | do app'
  ])
  assert.equal(l.items.at(-1)!.description, 'Teste antes')
})

test('mcps: the connectors of this project, personal or limited to projects, and the plugin MCPs that do not start', () => {
  const l = panelList('mcps', source({
    plugins: [{ id: 'cd', name: 'devtools', kind: 'mcp', dir: '/r/cd', note: '' }],
    connectors: { logins: [], list: [
      conn('geral', { description: 'Serve para tudo' }),
      conn('so-loja', { projects: ['/x/loja'], status: 'precisa de login' }),
      conn('de-outro', { projects: ['/x/blog'] })
    ] }
  }), project, 'claude', [])
  assert.deepEqual(brief(l), ['geral | pessoal', 'so-loja | projeto'])
  assert.deepEqual(l.items.map((i) => i.description), ['Serve para tudo', 'pede login ao ser usado'])
  assert.deepEqual(l.missing.map((m) => m.name), ['MCP do plugin devtools'])
})

test('codex and antigravity say what they do not load, and list nothing of it', () => {
  const s = source({ connectors: { list: [conn('geral')], logins: [] } })
  const skills = panelList('skills', s, project, 'codex', [skill('pessoal:a')])
  assert.deepEqual([skills.items, skills.note, skills.install], [[], 'Codex não carrega plugins nem skills do app', false])
  assert.deepEqual(brief(panelList('mcps', s, project, 'codex', [])), ['geral | pessoal'])
  const anti = panelList('mcps', s, project, 'antigravity', [])
  assert.deepEqual([anti.items, anti.install], [[], false])
  assert.match(anti.note!, /Antigravity/)
})

test('a demo or a project on another machine cannot be listed, except the skills that machine reports', () => {
  const demo = { ...project, demo: true } as Project
  const far = { ...project, machine: { remote: true } } as unknown as Project
  for (const kind of ['plugins', 'mcps'] as const) {
    const l = panelList(kind, source(), far, 'claude', [])
    assert.deepEqual([l.items, l.install], [[], false])
    assert.ok(l.note)
  }
  const l = panelList('skills', source(), far, 'claude', [skill('pessoal:a')])
  assert.deepEqual([brief(l), l.install], [['/pessoal:a | pessoal'], false])
  assert.deepEqual(panelList('skills', source(), demo, 'claude', [skill('pessoal:a')]).items, [])
})

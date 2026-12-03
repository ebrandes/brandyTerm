import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadoutFor } from '../../shared/thread-loadout.ts'
import type { UserPlugin } from '../../shared/types.ts'
import { DEFAULT_ON, fallbackIds, fallbackInstalls, withDefaults } from './default-on.ts'
import { skillsPaths } from './paths.ts'
import { projectDirs } from './project-dirs.ts'
import { readList, writeList } from './project-list.ts'
import { projectView, toggle, type ViewInput } from './view.ts'

const MP = 'mattpocock-skills@mattpocock'
const found = [
  { id: MP, scope: 'user' as const, dir: '/p/mp' },
  { id: 'outro@loja', scope: 'user' as const, dir: '/p/outro' }
]
const none = { on: [], off: [] }
const installed = new Map([[MP, '/p/mp']])
const plugin: UserPlugin = { id: MP, name: 'mattpocock-skills', scope: 'user', skills: 25, commands: 0, agents: 0, hooks: false, mcp: false, on: true }

function folder(t: { after(fn: () => void): void }, list?: { sem?: string[] }) {
  const base = mkdtempSync(join(tmpdir(), 'defon-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const project = join(base, 'projeto')
  mkdirSync(project)
  if (list) writeList(project, { versao: 1, plugins: [], skills: [], sem: list.sem ?? [] })
  return { project, paths: skillsPaths(join(base, 'userData')) }
}

const view = (over: Partial<ViewInput>) =>
  projectView({ list: null, itens: withDefaults([]), installed: [plugin], libSkills: new Set(), fallbackOn: new Set([MP]), platform: 'win32', semCatalogo: true, ...over })

test('mattpocock ativas em todo projeto: sem lista e sem escolha salva, a thread recebe o plugin', () => {
  assert.deepEqual(fallbackInstalls(found, none, '/qualquer').map((f) => f.dir), ['/p/mp'])
  assert.deepEqual([...fallbackIds(found, none, '/qualquer')], [MP])
})

test('mattpocock ativas em todo projeto: uma lista que não a cita também recebe, com ou sem biblioteca', (t) => {
  const { project, paths } = folder(t, {})
  assert.deepEqual(projectDirs(project, paths, installed, process.platform), ['/p/mp'])
  mkdirSync(join(paths.lib, 'biblioteca'), { recursive: true })
  writeFileSync(join(paths.lib, 'biblioteca', 'catalogo.json'), JSON.stringify({ versao: 1, itens: [{ id: MP, tipo: 'plugin' }] }))
  assert.deepEqual(projectDirs(project, paths, installed, process.platform), ['/p/mp'])
})

test('desligada no projeto fica desligada, mesmo sem biblioteca e ligada no conjunto antigo', (t) => {
  const { project, paths } = folder(t, { sem: [MP] })
  assert.deepEqual(projectDirs(project, paths, installed, process.platform, ['/p/mp', '/p/pessoal']), ['/p/pessoal'])
  const v = view({ list: readList(project).list })
  assert.equal(v.rows[0].on, false)
  const loadout = loadoutFor(
    { plugins: [], userPlugins: { list: [plugin] }, projectSkills: { p1: { ...v, aviso: 'sem biblioteca' } }, connectors: undefined },
    { id: 'p1', path: project } as never,
    { agent: 'claude' }
  )
  assert.deepEqual(loadout?.plugins, [])
})

test('o painel mostra a skill ligada como base; o botão desliga e religa só naquele projeto', async (t) => {
  const { project } = folder(t)
  const row = view({}).rows[0]
  assert.deepEqual([row.id, row.on, row.sempre], [MP, true, true])
  const deps = { itens: withDefaults([]), installed, fallbackOn: new Set([MP]), install: async () => ({ ok: true }) }
  await toggle(project, MP, false, deps)
  assert.deepEqual(readList(project).list?.sem, [MP])
  await toggle(project, MP, true, deps)
  assert.deepEqual(readList(project).list?.sem, [])
})

test('sem o plugin instalado, aparece como faltando', () => {
  const ids = fallbackIds([], none, '/qualquer')
  assert.deepEqual(view({ installed: [], fallbackOn: ids }).missing, [MP])
})

test('desligar no painel geral continua valendo para projetos sem lista', () => {
  const off = { on: [], off: [MP] }
  assert.deepEqual(fallbackInstalls(found, off, '/qualquer'), [])
  assert.equal(fallbackIds(found, off, '/qualquer').size, 0)
})

test('o catálogo da biblioteca não tira o padrão', () => {
  const [item] = withDefaults([{ id: MP, tipo: 'plugin', descricao: 'da biblioteca', tags: ['x'] }])
  assert.deepEqual([item.sempre, item.descricao], [true, 'da biblioteca'])
  assert.equal(withDefaults([]).length, DEFAULT_ON.length)
})

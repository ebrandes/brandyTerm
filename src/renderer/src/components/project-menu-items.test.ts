import test from 'node:test'
import assert from 'node:assert/strict'
import { projectMenuItems, type ProjectMenuHandlers } from './project-menu-items.ts'
import type { Project } from '../../../shared/types.ts'

const proj = (extra: Partial<Project> = {}) =>
  ({ id: 'p1', name: 'p1', path: '/x/p1', demo: false, busy: false, threads: [], ...extra }) as unknown as Project

const calls: string[] = []
const h: ProjectMenuHandlers = {
  rename: () => calls.push('rename'),
  icon: () => calls.push('icon'),
  ask: (kind) => calls.push(`ask:${kind}`),
  archive: () => calls.push('archive'),
  allowAll: (on) => calls.push(`allowAll:${on}`),
  reveal: () => calls.push('reveal'),
  copy: () => calls.push('copy'),
  platform: 'darwin'
}
const byId = (items: ReturnType<typeof projectMenuItems>, id: string) => items.find((i) => i.id === id)!

test('mesmos itens, na mesma ordem, de hoje', () => {
  const items = projectMenuItems(proj(), h)
  assert.deepEqual(items.map((i) => i.id), ['rename', 'icon', 'archive', 'allow-all', 'clear', 'reveal', 'copy', 'remove'])
  assert.deepEqual(items.map((i) => i.label), [
    'Renomear', 'Mudar ícone…', 'Arquivar', 'Permitir tudo neste projeto', 'Limpar contexto do coordenador',
    'Abrir no Finder', 'Copiar caminho', 'Remover do BrandyTerm'
  ])
  assert.equal(byId(items, 'remove').danger, true)
})

test('projeto remoto: allow-all desabilitado com o nome da máquina', () => {
  const p = proj({ machine: { id: 'm', name: 'MacBook', os: 'mac', remote: true, online: true } as Project['machine'] })
  const items = projectMenuItems(p, h)
  assert.equal(byId(items, 'allow-all').disabled, 'Só dá para mudar em MacBook.')
  assert.equal(byId(items, 'reveal').disabled, 'A pasta está em MacBook.')
  // the icon of another machine's project is its initials: nothing to change here
  assert.equal(items.find((i) => i.id === 'icon'), undefined)
  assert.ok(byId(items, 'rename'))
})

test('demo: clear e allow-all desabilitados', () => {
  const items = projectMenuItems(proj({ demo: true }), h)
  assert.equal(byId(items, 'clear').disabled, 'Projeto de demonstração.')
  assert.equal(byId(items, 'allow-all').disabled, 'Projeto de demonstração.')
  assert.ok(!byId(items, 'remove').disabled)
})

test('ocupado: clear e remove trazem o motivo; contém remove', () => {
  const items = projectMenuItems(proj({ busy: true }), h)
  assert.match(byId(items, 'remove').disabled ?? '', /coordenador está respondendo/)
  assert.match(byId(items, 'clear').disabled ?? '', /coordenador está respondendo/)
})

test('sem pasta: abrir e copiar desabilitados', () => {
  const items = projectMenuItems(proj({ path: null }), h)
  assert.equal(byId(items, 'reveal').disabled, 'Este projeto não tem pasta.')
  assert.equal(byId(items, 'copy').disabled, 'Este projeto não tem pasta.')
})

test('cada item chama a ação certa', () => {
  calls.length = 0
  const items = projectMenuItems(proj({ allowAll: true }), h)
  assert.equal(byId(items, 'allow-all').label, 'Voltar a pedir aprovação')
  for (const i of items) i.run()
  assert.deepEqual(calls, ['rename', 'icon', 'archive', 'allowAll:false', 'ask:clear', 'reveal', 'copy', 'ask:remove'])
})

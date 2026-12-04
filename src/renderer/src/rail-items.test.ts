import test from 'node:test'
import assert from 'node:assert/strict'
import { railItems } from './rail-items.ts'
import { offlineLabel, type MachineGroup } from './machine-groups.ts'
import type { Project } from '../../shared/types.ts'

const proj = (id: string, extra: Partial<Project> = {}) => ({ id, name: id, ...extra }) as unknown as Project
const group = (id: string, projects: Project[], extra: Partial<MachineGroup> = {}): MachineGroup => ({ id, name: id.toUpperCase(), local: id === 'a', online: true, projects, ...extra })

test('dois grupos, um offline: machine, p, p, machine, p', () => {
  const since = new Date(2025, 0, 2, 9, 5).toISOString()
  const items = railItems([group('a', [proj('p1'), proj('p2')]), group('b', [proj('p3')], { online: false, since })])
  assert.deepEqual(items.map((i) => i.kind), ['machine', 'project', 'project', 'machine', 'project'])
  assert.equal(items[3].tip, `B — ${offlineLabel(since)}`)
  assert.equal(items[3].tip, 'B — offline desde 09:05')
  assert.equal(items[0].tip, 'A (este)')
})

test('com um grupo não há machine e o tip é só o nome', () => {
  const items = railItems([group('a', [proj('p1'), proj('p2')])])
  assert.deepEqual(items.map((i) => i.kind), ['project', 'project'])
  assert.equal(items[0].tip, 'p1')
})

test('agrupado: tip do projeto leva a máquina; demo leva " · demo"', () => {
  const items = railItems([group('a', [proj('p1', { demo: true })]), group('b', [proj('p2')])])
  assert.equal(items[1].tip, 'p1 · A · demo')
  assert.equal(items[3].tip, 'p2 · B')
  assert.equal(railItems([group('a', [proj('d', { demo: true })])])[0].tip, 'd · demo')
})

test('arquivado só aparece quando revealedId bate', () => {
  const g = [group('a', [proj('p1'), proj('old', { archivedAt: '2025-01-01' })])]
  assert.deepEqual(railItems(g).map((i) => i.tip), ['p1'])
  assert.deepEqual(railItems(g, 'other').map((i) => i.tip), ['p1'])
  assert.deepEqual(railItems(g, 'old').map((i) => i.tip), ['p1', 'old'])
})

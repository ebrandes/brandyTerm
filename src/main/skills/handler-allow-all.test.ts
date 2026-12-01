// skills cards with the real approvals queue: they follow the project's "permitir tudo".
import test from 'node:test'
import assert from 'node:assert/strict'
import { ThreadApprovals } from '../approvals.ts'
import { fixture, item } from './handler-fixture.ts'
import { readList } from './project-list.ts'

const imp = item('impeccable@impeccable')

test('project allow-all: a skills tool changes the list with no card', async (t) => {
  let cards = 0
  const queue = new ThreadApprovals(() => cards++)
  const f = fixture(t, { itens: [imp], allowAll: true, approvals: queue })
  assert.match(String(await f.call('skills_add', { id: imp.id, motivo: 'front' })), /Ligado/)
  assert.equal(cards, 0)
  assert.deepEqual(readList(f.project).list?.plugins, [{ id: imp.id }])
})

test('without project allow-all: the skills card waits for the user', async (t) => {
  const queue = new ThreadApprovals(() => {})
  const f = fixture(t, { itens: [imp], allowAll: false, approvals: queue })
  f.thread.steps = []
  const done = f.call('skills_add', { id: imp.id, motivo: 'front' })
  await new Promise((r) => setImmediate(r))
  assert.equal(f.thread.approval?.summary, `Ligar ${imp.id} neste projeto`)
  queue.respond(f.thread, f.thread.approval!.id, 'deny')
  assert.equal(await done, 'Recusado pelo usuário.')
})

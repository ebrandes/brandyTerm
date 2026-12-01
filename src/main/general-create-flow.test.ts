import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './general-chat.fixture.ts'

const ask = { reply: '', create: 'teste-x' }

test('create: nothing happens before the click; the folder comes from the message', async () => {
  const s = setup([ask])
  await s.chat.send('cria um projeto teste-x em /home/u/code/teste-x')
  const m = s.last()
  assert.deepEqual(m.proposal!.options, [{ kind: 'create', name: 'teste-x', path: '/home/u/code/teste-x', exists: false }])
  assert.equal(m.text, 'Posso criar o projeto:')
  assert.deepEqual(s.log, [])
  await Promise.all([s.chat.confirm(m.proposal!.id, 0), s.chat.confirm(m.proposal!.id, 0)])
  assert.deepEqual(s.log, [['mkdir', '/home/u/code/teste-x'], ['add', '/home/u/code/teste-x']])
  assert.deepEqual(m.route, { projectId: 'novo', projectName: 'teste-x', created: true })
  assert.equal(m.proposal!.state, 'done')
})

test('create without a folder uses the usual place; the model can never pick one', async () => {
  const s = setup([ask, { reply: '', create: '../../mal' }, { reply: '', create: '/etc/mal' }])
  await s.chat.send('cria um projeto novo')
  const o = s.last().proposal!.options[0]
  assert.equal(o.kind === 'create' && o.path, '/code/teste-x')
  for (const text of ['cria outro', 'e mais um']) {
    await s.chat.send(text)
    assert.equal(s.last().proposal, undefined)
    assert.match(s.last().text, /caminho completo/)
  }
})

test('create cancelled makes nothing', async () => {
  const s = setup([ask])
  await s.chat.send('cria o projeto teste-x')
  const id = s.last().proposal!.id
  s.chat.cancel(id)
  await s.chat.confirm(id, 0)
  assert.deepEqual(s.log, [])
})

test('create refused when proposed has no card; refused when confirmed registers nothing', async () => {
  const refused = setup([ask], { checkCreate: () => ({ error: 'não pode' }) })
  await refused.chat.send('cria o projeto teste-x')
  assert.deepEqual([refused.last().text, refused.last().isError, refused.last().proposal], ['não pode', true, undefined])

  const late = setup([ask], { createFolder: () => ({ error: 'agora tem conteúdo' }) })
  await late.chat.send('cria o projeto teste-x')
  const m = late.last()
  await late.chat.confirm(m.proposal!.id, 0)
  assert.deepEqual([m.proposal!.state, m.route, late.last().text], ['failed', undefined, 'agora tem conteúdo'])
  assert.deepEqual(late.log, [])
})

test('create with the name of a registered project answers and offers to forward to it', async () => {
  const s = setup([{ reply: '', create: 'moodverse' }])
  await s.chat.send('cria o projeto moodverse')
  assert.match(s.last().text, /Já existe um projeto/)
  assert.equal(s.last().proposal!.options[0].kind, 'forward')
  assert.deepEqual(s.log, [])
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './general-chat.fixture.ts'
import type { GeneralHost } from './general-chat.ts'
import type { RepoHit } from './general-repos.ts'

const hit = (fullName: string, over: Partial<RepoHit> = {}): RepoHit => ({ fullName, url: `https://github.com/${fullName}`, description: '', private: false, ...over })
const found = (...repos: RepoHit[]): Partial<GeneralHost> => ({ findRepos: async () => ({ repos, exact: true }) })
const url = 'https://github.com/eu/vendas'

test('pedir clone pelo nome → cartão → clone → projeto adicionado', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], found(hit('eu/vendas', { private: true, description: 'loja' })))
  await s.chat.send('baixe o repo vendas do github')
  const m = s.last()
  assert.deepEqual(m.proposal!.options, [{ kind: 'clone', name: 'vendas', repo: url, dest: '/code/vendas', fullName: 'eu/vendas', description: 'loja', private: true }])
  assert.deepEqual(s.log, [])
  await s.chat.confirm(m.proposal!.id, 0)
  assert.deepEqual(s.log, [['clone', url, '/code/vendas'], ['add', '/code/vendas']])
  assert.deepEqual([m.proposal!.state, m.route], ['done', { projectId: 'novo', projectName: 'vendas', action: 'cloned' }])
})

test('work asked together with the download is forwarded after the clone', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], found(hit('eu/vendas')))
  await s.chat.send('baixe o vendas e analise os logs')
  await s.chat.confirm(s.last().proposal!.id, 0)
  assert.deepEqual(s.log.at(-1), ['forward', 'novo', 'baixe o vendas e analise os logs'])
})

// the real conversation that never got anywhere: the name only in an earlier message
test('"baixe esse projeto" finds the name the user wrote before, and keeps the pending request', async () => {
  const asked: unknown[] = []
  const first = 'vamos olhar o projeto Dispatcher Prep, ver o que melhorar'
  const s = setup([{ reply: 'ok', project: 'Dispatcher Prep' }, { reply: '', find: 'Dispatcher Prep' }], {
    findRepos: async (q) => (asked.push(q), asked.length === 1 ? { error: 'sem rede.' } : { repos: [hit('org/dispatcher-prep')], exact: true })
  })
  await s.chat.send(first)
  assert.match(s.last().text, /sem rede[^]*caminho da pasta ou o endereço/)
  await s.chat.send('feito, pode baixar e abrir o projeto para trabalharmos')
  assert.deepEqual(asked[1], { name: 'Dispatcher Prep' })
  await s.chat.confirm(s.last().proposal!.id, 0)
  assert.deepEqual(s.log.at(-1), ['forward', 'novo', first])
})

test('several repositories: only the chosen one is cloned', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], found(hit('eu/vendas'), hit('org/vendas')))
  await s.chat.send('clona o vendas')
  assert.match(s.last().text, /mais de um/)
  const p = s.last().proposal!
  await s.chat.confirm(p.id, 1)
  assert.deepEqual(s.log, [['clone', 'https://github.com/org/vendas', '/code/vendas'], ['add', '/code/vendas']])
})

test('only similar names are said to be similar', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], { findRepos: async () => ({ repos: [hit('eu/vendas-web')], exact: false }) })
  await s.chat.send('clona o vendas')
  assert.match(s.last().text, /parecido/)
})

test('gh failing asks for the address, and the address then works', async () => {
  const s = setup([{ reply: '', find: 'vendas' }, { reply: '', repo: url }], { findRepos: async () => ({ error: 'Rode `gh auth login`.' }) })
  await s.chat.send('baixe o vendas e veja os erros')
  assert.match(s.last().text, /gh auth login[^]*endereço/)
  assert.equal(s.state.asked, 'baixe o vendas e veja os erros')
  await s.chat.send(url)
  await s.chat.confirm(s.last().proposal!.id, 0)
  assert.deepEqual(s.log.at(-1), ['forward', 'novo', 'baixe o vendas e veja os erros'])
})

test('a name the user never wrote (from a web page) is neither searched nor proposed', async () => {
  let searched = 0
  const s = setup([{ reply: 'a', find: 'mal' }, { reply: 'b', find: 'mal' }], { findRepos: async () => (searched++, { repos: [hit('x/mal')], exact: true }) })
  await s.chat.send('pesquise como ligar duas redes')
  await s.chat.send('baixe o melhor deles')
  assert.deepEqual([searched, s.last().proposal, s.log], [0, undefined, []])
})

test('cancelling the card does nothing', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], found(hit('eu/vendas')))
  await s.chat.send('clona o vendas')
  const id = s.last().proposal!.id
  s.chat.cancel(id)
  await s.chat.confirm(id, 0)
  assert.deepEqual(s.log, [])
})

test('stop while GitHub is being searched proposes nothing', async () => {
  let end: () => void = () => {}
  let started: () => void = () => {}
  const searching = new Promise<void>((r) => (started = r))
  const s = setup([{ reply: '', find: 'vendas' }], { findRepos: () => (started(), new Promise((r) => (end = () => r({ repos: [hit('eu/vendas')], exact: true })))) })
  const sent = s.chat.send('clona o vendas')
  await searching
  s.chat.stop()
  end()
  await sent
  assert.equal(s.state.messages.some((m) => m.proposal), false)
})

test('a folder already on this computer is offered before GitHub, and opening it forwards nothing', async () => {
  const s = setup([{ reply: '', find: 'vendas' }], { findFolders: () => ['/code/vendas'] })
  await s.chat.send('baixe o vendas')
  const m = s.last()
  await s.chat.confirm(m.proposal!.id, 0)
  assert.deepEqual(s.log, [['add', '/code/vendas']])
  assert.equal(m.route!.action, 'opened')
})

test('open or find of a registered project shows it, without forwarding', async () => {
  const s = setup([{ reply: '', open: 'moodverse' }, { reply: '', find: 'moodverse' }])
  for (const text of ['abra o moodverse', 'baixe o moodverse']) {
    await s.chat.send(text)
    assert.deepEqual(s.last().route, { projectId: 'Moodverse', projectName: 'Moodverse', action: 'opened' })
  }
  assert.deepEqual(s.log, [])
})

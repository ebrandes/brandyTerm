import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Project } from '../shared/types.ts'
import { cites, decideRoute, onlyLocator, parseDecision, pathsIn, repoName, validRepoUrl } from './general-route.ts'

const project = (name: string, over: Partial<Project> = {}) => ({ id: name, name, path: `/code/${name}`, demo: false, ...over }) as Project
const mood = project('Moodverse')

test('no project: answers, with nothing to suggest', () => {
  assert.deepEqual(decideRoute({ reply: 'oi' }, ['o que é um rebase?'], [mood]), { kind: 'answer', suggest: [] })
})

test('existing project, ignoring case and accents: forwards', () => {
  const r = decideRoute({ reply: '', project: 'moodversé' }, ['quero ver os logs do moodverse'], [mood])
  assert.equal(r.kind === 'forward' && r.project.id, 'Moodverse')
})

test('a project that is not registered is unknown, even when the model claims it', () => {
  assert.deepEqual(decideRoute({ reply: '', project: 'Fantasma' }, ['logs do fantasma'], [mood]), { kind: 'unknown', name: 'Fantasma' })
})

test('two matches are ambiguous', () => {
  const two = [mood, project('mood-verse', { id: 'b' })]
  const r = decideRoute({ reply: '', project: 'moodverse' }, ['x'], two)
  assert.equal(r.kind === 'ambiguous' && r.projects.length, 2)
})

test('demo, archived and remote projects are never a destination', () => {
  const hidden = [project('Moodverse', { demo: true }), project('Moodverse', { archivedAt: 'x' }), project('Moodverse', { machine: { remote: true } as Project['machine'] })]
  assert.equal(decideRoute({ reply: '', project: 'Moodverse' }, ['logs do moodverse'], hidden).kind, 'unknown')
})

test('a general question gets no button, even when a word matches a project name', () => {
  assert.deepEqual(decideRoute({ reply: 'é um nome' }, ['Moodverse é um bom nome?'], [mood]), { kind: 'answer', suggest: [] })
  assert.deepEqual(decideRoute({ reply: 'uma API é…' }, ['o que é uma api?'], [project('api')]), { kind: 'answer', suggest: [] })
})

test('a name the model made up, not asked for as a project, is just answered', () => {
  assert.deepEqual(decideRoute({ reply: 'React é…', project: 'React' }, ['como funciona um hook?'], [mood]), { kind: 'answer', suggest: [] })
})

test('a project the last message does not cite is only suggested', () => {
  const r = decideRoute({ reply: 'depende', project: 'moodverse' }, ['logs do moodverse', 'e os testes dele?'], [mood])
  assert.deepEqual(r, { kind: 'answer', suggest: [mood] })
})

test('a message that only gives the folder or address counts as citing', () => {
  assert.equal(decideRoute({ reply: '', project: 'moodverse' }, ['está em ~/code/mv'], [mood]).kind, 'forward')
})

test('create: a new name is a create route; a registered name is only suggested; an address wins', () => {
  assert.deepEqual(decideRoute({ reply: '', create: 'teste-x' }, ['cria o projeto teste-x'], [mood]), { kind: 'create', name: 'teste-x' })
  assert.deepEqual(decideRoute({ reply: '', create: 'moodverse' }, ['cria o moodverse'], [mood]), { kind: 'answer', suggest: [mood], taken: 'moodverse' })
  const url = 'https://github.com/a/vendas'
  assert.equal(decideRoute({ reply: '', create: 'vendas', repo: url }, [`clona ${url}`], [mood]).kind, 'unknown')
  assert.equal(parseDecision({ reply: 'a', create: ' x ' }, '').create, 'x')
})

test('Windows folders are read from the message', () => {
  assert.deepEqual(pathsIn('cria em C:\\Users\\eu\\Projects\\x.', '/h'), ['C:\\Users\\eu\\Projects\\x'])
  assert.deepEqual(pathsIn('em "D:/meus projetos/x"', '/h'), ['D:/meus projetos/x'])
  assert.equal(pathsIn('em ~\\code', '/h').length, 1)
  assert.ok(onlyLocator('está em C:\\code\\x'))
})

test('names match whole words only', () => {
  assert.equal(cites('moodversexyz', 'Moodverse'), false)
  assert.ok(cites('logs do brandy term', 'brandy-term'))
  assert.ok(cites('logs do v', 'v'))
})

test('only an address the user wrote is accepted', () => {
  const url = 'https://github.com/acme/vendas.git'
  const d = { reply: '', project: 'vendas', repo: url }
  assert.deepEqual(decideRoute(d, [`clona ${url}.`, 'agora'], [mood]), { kind: 'unknown', name: 'vendas', repo: url })
  assert.equal((decideRoute(d, ['clona o vendas'], [mood]) as { refused?: boolean }).refused, true)
  assert.equal((decideRoute(d, [`${url}-outro`], [mood]) as { refused?: boolean }).refused, true)
})

test('address formats', () => {
  for (const ok of ['https://github.com/a/b', 'ssh://git@host:22/a/b.git', 'git@github.com:a/b.git']) assert.ok(validRepoUrl(ok), ok)
  for (const bad of ['http://x.com/a/b', 'file:///etc', 'ext::sh -c id', '--upload-pack=id', 'git@-oProxyCommand=id:a/b', 'ssh://-oProxyCommand=id/a', 'https://u:p@x.com/a/b', 'https://x.com/..', '/tmp/repo']) {
    assert.equal(validRepoUrl(bad), false, bad)
  }
  assert.equal(repoName('git@github.com:a/b.git'), 'b')
})

test('decision parsing: structured, text with JSON around, and plain text', () => {
  assert.deepEqual(parseDecision({ reply: 'a', project: ' ' }, ''), { reply: 'a', project: undefined, repo: undefined, create: undefined })
  assert.equal(parseDecision(undefined, 'ok {"reply":"b","project":"X"}').project, 'X')
  assert.deepEqual(parseDecision(undefined, 'só texto'), { reply: 'só texto' })
})

test('paths and locator-only messages', () => {
  assert.deepEqual(pathsIn('está em ~/code/x/.', '/h'), ['/h/code/x'])
  assert.deepEqual(pathsIn('é "/a b/c"', '/h'), ['/a b/c'])
  assert.ok(onlyLocator('está em ~/code/x'))
  assert.ok(onlyLocator('https://github.com/a/b'))
  assert.equal(onlyLocator('vendas caíram'), false)
})

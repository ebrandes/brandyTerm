import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findRepos, type GhResult, type RepoDeps } from './general-repos.ts'

const row = (fullName: string, over: object = {}) => ({ fullName, url: `https://github.com/${fullName}`, description: null, isPrivate: false, ...over })
const ok = (stdout: string): GhResult => ({ code: 0, stdout, stderr: '' })
const bad = (stderr: string, code: number | null = 1): GhResult => ({ code, stdout: '', stderr })
const mine = ok(['eu/dispatch-focus', 'org/Vendas', 'eu/vendas-web', 'eu/outro'].map((n) => JSON.stringify(row(n, { isPrivate: true }))).join('\n') + '\n')

function gh(...answers: GhResult[]) {
  const calls: string[][] = []
  const deps: RepoDeps = { path: async () => '/bin', resolve: () => ({ cmd: 'gh', prefix: [] }), exec: async (_, args) => (calls.push(args), answers.shift()!) }
  return { calls, deps }
}
const names = async (r: ReturnType<typeof findRepos>) => {
  const x = await r
  assert.ok('repos' in x, JSON.stringify(x))
  return [x.exact, x.repos.map((h) => h.fullName)]
}

test('the account, organizations included, is looked at first: exact, then containing, then similar', async () => {
  const a = gh(mine)
  assert.deepEqual(await names(findRepos({ name: 'vendas' }, a.deps)), [true, ['org/Vendas']])
  assert.match(a.calls[0][1], /organization_member/)
  assert.deepEqual(await names(findRepos({ name: 'vend' }, gh(mine).deps)), [false, ['org/Vendas', 'eu/vendas-web']])
  assert.deepEqual(await names(findRepos({ name: 'Dispatcher Prep' }, gh(mine).deps)), [false, ['eu/dispatch-focus']])
})

test('owner/name is viewed when it is not in the account, with the name after "--"', async () => {
  const a = gh(mine, ok(JSON.stringify({ nameWithOwner: 'x/lib', url: 'https://github.com/x/lib', description: 'd', isPrivate: false })))
  assert.deepEqual(await names(findRepos({ owner: 'x', name: 'lib' }, a.deps)), [true, ['x/lib']])
  assert.deepEqual(a.calls[1].slice(-2), ['--', 'x/lib'])
})

test('nothing in the account searches GitHub; addresses that are not safe are dropped', async () => {
  const a = gh(mine, ok(JSON.stringify([row('y/zzz'), row('y/mal', { url: '--upload-pack=id' }), row('y/fora', { url: 'https://evil.test/y/z' })])))
  assert.deepEqual(await names(findRepos({ name: 'zzz' }, a.deps)), [false, ['y/zzz']])
  assert.deepEqual(a.calls[1].slice(0, 2), ['search', 'repos'])
  assert.match(((await findRepos({ name: 'zzz' }, gh(mine, ok('[]')).deps)) as { error: string }).error, /Não achei nenhum/)
})

test('errors say what to do', async () => {
  const error = async (d: RepoDeps) => ((await findRepos({ name: 'a' }, d)) as { error: string }).error
  assert.match(await error({ ...gh().deps, resolve: () => null }), /não está instalado/)
  assert.match(await error(gh(bad('To get started with GitHub CLI, please run:  gh auth login')).deps), /gh auth login/)
  assert.match(await error(gh(bad('', null)).deps), /demorou/)
  assert.match(await error(gh(bad('boom')).deps), /boom/)
})

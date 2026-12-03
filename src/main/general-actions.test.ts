import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Project } from '../shared/types.ts'
import type { Exec } from './agent-actions.ts'
import { cloneDest, cloneRepo, findFolders, searchRoots } from './general-actions.ts'

function home(t: { after(fn: () => void): void }) {
  const h = mkdtempSync(join(tmpdir(), 'general-'))
  t.after(() => rmSync(h, { recursive: true, force: true }))
  const make = (p: string) => (mkdirSync(join(h, p), { recursive: true }), join(h, p))
  return { h, make }
}
const project = (path: string) => ({ id: path, name: 'p', path, demo: false }) as Project

test('finds folders two levels down, skipping hidden ones, dependencies, shortcuts and the notes', (t) => {
  const { h, make } = home(t)
  const a = make('Projects/Vendas')
  const b = make('Projects/cliente/vendas')
  make('Projects/x/y/vendas')
  make('Projects/.cache/vendas')
  make('Projects/node_modules/vendas')
  make('notas/Vivo/vendas')
  symlinkSync(join(h, 'notas'), join(h, 'Projects', 'atalho'))
  assert.deepEqual(findFolders('vendas', [join(h, 'Projects'), join(h, 'notas')], h).sort(), [a, b].sort())
})

test('search roots and clone destination follow where the projects are', (t) => {
  const { h, make } = home(t)
  const projects = [project(make('code/a')), project(make('code/b'))]
  assert.deepEqual(searchRoots(projects, h), [join(h, 'code'), join(h, 'Projects')])
  assert.equal(cloneDest('novo', projects, h), join(h, 'code', 'novo'))
  assert.equal(cloneDest('a', projects, h), join(h, 'code', 'a-2'))
  assert.equal(cloneDest('../..', [], h), join(h, 'Projects', 'projeto'))
  assert.equal(cloneDest('n', [project(make('notas/p'))], h), join(h, 'Projects', 'n'))
})

const fake = (code: Promise<number | null>, calls: unknown[], onCancel = () => {}): Exec => (cli, args, onLine, opts) => {
  calls.push([cli.cmd, args, opts])
  onLine('fatal: repository not found')
  return { done: code, cancel: onCancel }
}
const path = async () => '/login/bin'

test('clone runs git without a shell or prompts and reports its last line on failure', async (t) => {
  const { h } = home(t)
  const calls: unknown[] = []
  const dest = join(h, 'x')
  assert.equal(await cloneRepo('https://h/a/b', dest, { exec: fake(Promise.resolve(0), calls), path }).done, undefined)
  assert.deepEqual(calls[0], ['git', ['clone', '--', 'https://h/a/b', dest], { path: '/login/bin', env: { GIT_TERMINAL_PROMPT: '0' } }])
  assert.match((await cloneRepo('https://h/a/b', dest, { exec: fake(Promise.resolve(128), []), path }).done)!, /not found/)
  assert.match((await cloneRepo('https://h/a/b', h, { exec: fake(Promise.resolve(0), calls), path }).done)!, /já existe/)
  assert.equal(calls.length, 1)
})

test('only a github.com https clone takes the credential from gh, when there is one', async (t) => {
  const { h } = home(t)
  const args = async (url: string, gh?: string) => {
    const calls: [string, string[]][] = []
    await cloneRepo(url, join(h, 'z'), { exec: fake(Promise.resolve(0), calls), path, gh: () => gh }).done
    return calls[0][1]
  }
  const key = 'credential.https://github.com.helper='
  assert.deepEqual((await args('https://github.com/a/b', 'C:\\Program Files\\gh.exe')).slice(0, 5), ['-c', key, '-c', `${key}!'C:/Program Files/gh.exe' auth git-credential`, 'clone'])
  assert.equal((await args('https://github.com/a/b'))[0], 'clone')
  assert.equal((await args('https://gitlab.com/a/b', '/bin/gh'))[0], 'clone')
  assert.equal((await args('git@github.com:a/b.git', '/bin/gh'))[0], 'clone')
})

test('clone cancel and timeout stop git', async (t) => {
  const { h } = home(t)
  for (const timeoutMs of [60_000, 5]) {
    let end: (c: null) => void = () => {}
    const run = cloneRepo('https://h/a/b', join(h, 'y'), { exec: fake(new Promise((r) => (end = r)), [], () => end(null)), path, timeoutMs })
    if (timeoutMs > 5) setImmediate(run.cancel)
    assert.match((await run.done)!, timeoutMs > 5 ? /cancelado/ : /demorou/)
  }
})

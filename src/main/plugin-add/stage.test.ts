import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { stage } from './stage.ts'
import { link, put, tmp } from './fixtures.ts'
import type { StageGit } from './git.ts'

/** A git that "downloads" a fixture folder per URL and records every call. */
export function fakeGit(repos: Record<string, string>): StageGit & { calls: string[][] } {
  const calls: string[][] = []
  let url = ''
  const run = ((args: string[], cwd: string) => {
    calls.push(args)
    const at = (word: string) => args.indexOf(word)
    if (at('remote') >= 0) url = args[args.length - 1]
    if (at('fetch') >= 0 && !repos[url]) return { code: 128, out: 'repository not found' }
    if (at('checkout') >= 0) cpSync(repos[url], cwd, { recursive: true, verbatimSymlinks: true })
    return { code: 0, out: at('rev-parse') >= 0 ? 'abc123' : '' }
  }) as StageGit & { calls: string[][] }
  run.calls = calls
  return run
}

const deps = (git: StageGit, home = tmp()) => ({ tmpRoot: tmp(), home, git })
const REPO = 'https://github.com/dono/repo.git'
const github = { kind: 'github', owner: 'dono', repo: 'repo' } as const
const manifest = (name: string) => ({ '.claude-plugin/plugin.json': { name } })

test('a standalone plugin; git runs without hooks, submodules or odd protocols', async () => {
  const git = fakeGit({ [REPO]: put(tmp(), manifest('solo')) })
  const s = await stage(github, deps(git))
  assert.equal(s.origin, 'https://github.com/dono/repo')
  assert.deepEqual(s.items.map((i) => [i.name, i.kind]), [['solo', 'plugin']])
  const got = await s.items[0].load()
  assert.equal(got.commit, 'abc123')
  assert.ok(existsSync(join(got.dir, '.claude-plugin', 'plugin.json')))
  const fetch = git.calls.find((c) => c.includes('fetch'))!
  assert.ok(fetch.includes('core.hooksPath=/dev/null') && fetch.includes('--no-recurse-submodules'))
  assert.ok(fetch.includes('protocol.ext.allow=never'))
  s.dispose()
  assert.equal(existsSync(got.dir), false)
})

test('a marketplace lists its plugins and downloads a remote one only when opened', async () => {
  const market = put(tmp(), {
    '.claude-plugin/marketplace.json': {
      name: 'loja',
      plugins: [
        { name: 'local', source: './plugins/local', description: 'daqui' },
        { name: 'longe', source: { source: 'github', repo: 'o/longe', ref: 'v1' } },
        { name: 'npm', source: { source: 'npm', package: 'x' } },
        { name: 'mal', source: { source: 'url', url: 'ext::sh -c id' } },
        { name: 'fora', source: '../..' },
      ],
    },
    'plugins/local/.claude-plugin/plugin.json': { name: 'local' },
  })
  const git = fakeGit({ [REPO]: market, 'https://github.com/o/longe.git': put(tmp(), manifest('longe')) })
  const s = await stage(github, deps(git))
  assert.deepEqual(s.items.map((i) => i.name), ['local', 'longe', 'npm', 'mal', 'fora'])
  assert.equal(git.calls.filter((c) => c.includes('fetch')).length, 1)
  assert.ok((await s.items[0].load()).dir.endsWith(join('plugins', 'local')))
  await s.items[1].load()
  assert.ok(git.calls.some((c) => c.includes('fetch') && c.at(-1) === 'v1'))
  await assert.rejects(s.items[2].load(), /npm/)
  await assert.rejects(s.items[3].load(), /https/)
  await assert.rejects(s.items[4].load(), /fora/)
  s.dispose()
})

test('loose skills: one item each, and all of them together', async () => {
  const git = fakeGit({ [REPO]: put(tmp(), { 'skills/a/SKILL.md': 'a', 'skills/b/SKILL.md': 'b' }) })
  const s = await stage(github, deps(git))
  assert.deepEqual(s.items.map((i) => [i.name, i.kind]), [['repo', 'plugin'], ['a', 'skill'], ['b', 'skill']])
  const sub = await stage({ ...github, sub: 'skills/b' }, deps(git))
  assert.deepEqual(sub.items.map((i) => [i.name, i.kind]), [['b', 'skill']])
})

test('an empty or missing repository is an error and leaves nothing behind', async () => {
  const empty = fakeGit({ [REPO]: put(tmp(), { 'README.md': 'x' }) })
  const d = deps(empty)
  await assert.rejects(stage(github, d), /Nenhum plugin ou skill/)
  assert.deepEqual(readdirSync(d.tmpRoot), [])
  const d2 = deps(fakeGit({}))
  await assert.rejects(stage(github, d2), /not found/)
  assert.deepEqual(readdirSync(d2.tmpRoot), [])
})

test('a local folder is copied aside, so what was reviewed is what gets installed', async (t) => {
  const src = put(tmp(), { ...manifest('pasta'), 'commands/a.md': 'a', '.git/config': 'x' })
  const linked = link(tmp(), join(src, 'atalho'))
  const s = await stage({ kind: 'folder', path: src }, deps(fakeGit({})))
  const got = await s.items[0].load()
  assert.notEqual(got.dir, src)
  put(src, { 'hooks/hooks.json': {} })
  assert.equal(existsSync(join(got.dir, 'hooks')), false)
  assert.equal(existsSync(join(got.dir, '.git')), false)
  if (!linked) return t.diagnostic('sem symlink nesta máquina')
  assert.equal(got.links?.length, 1)
  assert.equal(existsSync(join(got.dir, 'atalho')), false)
})

test('a folder that is not a package is refused before anything is copied', async () => {
  const d = deps(fakeGit({}))
  await assert.rejects(stage({ kind: 'folder', path: put(tmp(), { 'a.txt': 'a' }) }, d), /Nenhum plugin ou skill/)
  await assert.rejects(stage({ kind: 'folder', path: join(tmp(), 'nao-existe') }, d), /não encontrada/)
})

test('name@store reads the store Claude Code already has on this machine', async () => {
  const home = tmp()
  put(join(home, '.claude', 'plugins', 'marketplaces', 'loja'), {
    '.claude-plugin/marketplace.json': { plugins: [{ name: 'p', source: './p' }] },
    'p/.claude-plugin/plugin.json': { name: 'p' },
  })
  const s = await stage({ kind: 'market', name: 'p', market: 'loja' }, deps(fakeGit({}), home))
  assert.deepEqual(s.items.map((i) => i.name), ['p'])
  assert.ok(existsSync(join((await s.items[0].load()).dir, '.claude-plugin')))
  await assert.rejects(stage({ kind: 'market', name: 'z', market: 'loja' }, deps(fakeGit({}), home)), /não está/)
  await assert.rejects(stage({ kind: 'market', name: 'p', market: 'outra' }, deps(fakeGit({}), home)), /não está nesta máquina/)
})

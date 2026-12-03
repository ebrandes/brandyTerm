import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLibraryBoot, downloadReason, libraryNotice, type AsyncGit } from './library-boot.ts'
import { realGit } from './library.ts'

function tmp(t: { after(fn: () => void): void }): string {
  const d = mkdtempSync(join(tmpdir(), 'libboot-'))
  t.after(() => rmSync(d, { recursive: true, force: true }))
  return d
}

/** a clone that stays open until the test finishes it */
function fakeGit() {
  const calls: string[][] = []
  let finish: (r: { code: number; out: string }) => void = () => {}
  let started: () => void = () => {}
  const running = new Promise<void>((r) => (started = r))
  const git: AsyncGit = (args) => {
    calls.push(args)
    return new Promise((r) => {
      finish = r
      started()
    })
  }
  const end = (code = 0, out = '') => {
    const target = calls.at(-1)!.at(-1)!
    if (code === 0) mkdirSync(join(target, '.git'), { recursive: true })
    finish({ code, out })
  }
  return { git, calls, running, end }
}

function boot(dir: string, git: AsyncGit, url: () => string = () => 'https://github.com/a/b.git') {
  const seen: string[] = []
  const b = createLibraryBoot({ dir, url, git, changed: () => void seen.push(b.state().status) })
  return { b, seen }
}

test('missing: downloads into a side folder and only a whole clone becomes the library', async (t) => {
  const dir = join(tmp(t), 'biblioteca')
  const g = fakeGit()
  const { b, seen } = boot(dir, g.git)
  const done = b.ensure()
  assert.equal(b.state().status, 'baixando')
  assert.ok(b.pending())
  await g.running
  const target = g.calls[0].at(-1)!
  assert.notEqual(target, dir)
  assert.equal(existsSync(dir), false)
  g.end()
  await done
  assert.equal(b.state().status, 'pronto')
  assert.equal(b.pending(), null)
  assert.ok(existsSync(join(dir, '.git')))
  assert.equal(existsSync(target), false)
  assert.deepEqual(seen, ['baixando', 'pronto'])
})

test('already downloaded: nothing runs', async (t) => {
  const dir = tmp(t)
  mkdirSync(join(dir, '.git'))
  const g = fakeGit()
  const { b, seen } = boot(dir, g.git)
  await b.ensure()
  assert.equal(b.state().status, 'pronto')
  assert.deepEqual(g.calls, [])
  assert.deepEqual(seen, [])
})

test('asked twice while downloading: one clone', async (t) => {
  const dir = join(tmp(t), 'biblioteca')
  const g = fakeGit()
  const { b } = boot(dir, g.git)
  const a = b.ensure()
  const c = b.ensure()
  assert.equal(a, c)
  await g.running
  g.end()
  await c
  await b.ensure()
  assert.equal(g.calls.length, 1)
})

test('failure keeps the reason and leaves no half clone; the next opening tries again', async (t) => {
  const root = tmp(t)
  const dir = join(root, 'biblioteca')
  const g = fakeGit()
  const { b, seen } = boot(dir, g.git)
  const done = b.ensure()
  await g.running
  mkdirSync(g.calls[0].at(-1)!, { recursive: true })
  g.end(128, "fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com")
  await done
  assert.deepEqual(b.state(), { status: 'erro', motivo: 'sem rede ou GitHub inacessível' })
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(seen, ['baixando', 'erro'])
  const again = fakeGit()
  const next = boot(dir, again.git).b
  const retry = next.ensure()
  await again.running
  again.end()
  await retry
  assert.equal(next.state().status, 'pronto')
})

test('an invalid library setting is an error, not a crash', async (t) => {
  const g = fakeGit()
  const { b } = boot(join(tmp(t), 'biblioteca'), g.git, () => {
    throw new Error('biblioteca inválida')
  })
  await b.ensure()
  assert.deepEqual(b.state(), { status: 'erro', motivo: 'biblioteca inválida nas configurações' })
  assert.deepEqual(g.calls, [])
})

test('what a killed download left behind does not block the next one', async (t) => {
  const dir = join(tmp(t), 'biblioteca')
  mkdirSync(join(`${dir}-baixando`, '.git'), { recursive: true })
  writeFileSync(join(`${dir}-baixando`, 'resto'), 'x')
  const g = fakeGit()
  const { b } = boot(dir, g.git)
  const done = b.ensure()
  await g.running
  assert.equal(existsSync(`${dir}-baixando`), false)
  g.end()
  await done
  assert.equal(b.state().status, 'pronto')
})

test('a library folder with files but no clone is kept aside, never deleted', async (t) => {
  const root = tmp(t)
  const dir = join(root, 'biblioteca')
  mkdirSync(dir)
  writeFileSync(join(dir, 'meu.txt'), 'guardar')
  const g = fakeGit()
  const { b } = boot(dir, g.git)
  const done = b.ensure()
  await g.running
  g.end()
  await done
  assert.equal(b.state().status, 'pronto')
  const old = readdirSync(root).find((n) => n.startsWith('biblioteca-antiga-'))!
  assert.equal(readFileSync(join(root, old, 'meu.txt'), 'utf8'), 'guardar')
})

test('a clone that showed up meanwhile wins: the download is discarded', async (t) => {
  const root = tmp(t)
  const dir = join(root, 'biblioteca')
  const g = fakeGit()
  const { b } = boot(dir, g.git)
  const done = b.ensure()
  await g.running
  mkdirSync(join(dir, '.git'), { recursive: true })
  g.end()
  await done
  assert.equal(b.state().status, 'pronto')
  assert.deepEqual(readdirSync(root), ['biblioteca'])
})

test('with the real git: clones a repository end to end', async (t) => {
  const root = tmp(t)
  const src = join(root, 'origem')
  mkdirSync(src)
  writeFileSync(join(src, 'a.txt'), 'a')
  for (const args of [['init'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'a']]) {
    assert.equal(realGit(args, src).code, 0)
  }
  const dir = join(root, 'ud', 'biblioteca')
  const b = createLibraryBoot({ dir, url: () => src, changed: () => {} })
  await b.ensure()
  assert.deepEqual(b.state(), { status: 'pronto' })
  assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'a')
})

test('downloadReason: the usual failures in plain words', () => {
  assert.equal(downloadReason('fatal: Could not resolve host: github.com'), 'sem rede ou GitHub inacessível')
  assert.equal(downloadReason("fatal: could not read Username for 'https://github.com': terminal prompts disabled"), 'sem acesso ao repositório')
  assert.equal(downloadReason('remote: Repository not found.'), 'sem acesso ao repositório')
  assert.equal(downloadReason('spawn git ENOENT'), 'git não encontrado')
  assert.equal(downloadReason('Cloning into x...\nfatal: disco cheio'), 'fatal: disco cheio')
  assert.equal(downloadReason(''), 'o git não terminou')
})

test('libraryNotice: downloading replaces the warning; a failure keeps it with the reason', () => {
  assert.deepEqual(libraryNotice({ status: 'baixando' }, false), { aviso: 'Baixando biblioteca…', baixando: true })
  assert.deepEqual(libraryNotice({ status: 'erro', motivo: 'sem rede' }, false), {
    aviso: 'Biblioteca ainda não baixada (sem rede). O app tenta de novo na próxima abertura; ou rode /skill-init.',
  })
  assert.deepEqual(libraryNotice({ status: 'falta' }, false), { aviso: 'Biblioteca ainda não baixada: rode /skill-init para baixar.' })
  // downloaded by hand after a failure
  assert.deepEqual(libraryNotice({ status: 'erro', motivo: 'sem rede' }, true), {})
  assert.deepEqual(libraryNotice({ status: 'pronto' }, false, 'catálogo quebrado'), { aviso: 'catálogo quebrado: o painel mostra só o que está instalado.' })
})

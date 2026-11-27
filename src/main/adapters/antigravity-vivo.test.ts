import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vivoBlock, vivoDirs, vivoLinkBlock } from './antigravity-vivo.ts'

// agy's rule is case-sensitive: a shortcut inside the project could be a way around it
test('a shortcut inside the workspace that reaches Vivo is refused, however deep', async () => {
  const home = fakeHome()
  const proj = join(home, 'proj')
  mkdirSync(join(proj, 'a', 'node_modules'), { recursive: true })
  mkdirSync(join(home, 'fora'))
  symlinkSync(join(home, 'fora'), join(proj, 'ok'))
  symlinkSync(join(home, 'nao-existe'), join(proj, 'quebrado'))
  symlinkSync(proj, join(proj, 'a', 'volta'))
  assert.equal(await vivoLinkBlock(proj, home), undefined)
  for (const target of [join(home, 'notas', 'Vivo'), join(home, 'notas', 'Vivo', 'sub'), join(home, 'notas'), home]) {
    const link = join(proj, 'a', 'node_modules', 'atalho')
    symlinkSync(target, link)
    assert.match((await vivoLinkBlock(proj, home)) ?? '', /atalho/, target)
    rmSync(link)
  }
  rmSync(home, { recursive: true, force: true })
})

test('an outside folder that has a shortcut to Vivo is refused too', async () => {
  const home = fakeHome()
  mkdirSync(join(home, 'fora'))
  symlinkSync(join(home, 'notas', 'Vivo'), join(home, 'fora', 'v'))
  symlinkSync(join(home, 'fora'), join(home, 'proj', 'ok'))
  assert.ok(await vivoLinkBlock(join(home, 'proj'), home))
  rmSync(home, { recursive: true, force: true })
})

test('what the scan cannot read or resolve is refused', { skip: process.platform === 'win32' }, async () => {
  const home = fakeHome()
  const proj = join(home, 'proj')
  mkdirSync(join(proj, 'fechada'))
  chmodSync(join(proj, 'fechada'), 0o100)
  assert.match((await vivoLinkBlock(proj, home)) ?? '', /não consegui/)
  chmodSync(join(proj, 'fechada'), 0o700)
  symlinkSync(join(home, 'notas', 'Vivo', 'ainda-nao-existe'), join(proj, 'quebrado'))
  assert.match((await vivoLinkBlock(proj, home)) ?? '', /atalho/)
  rmSync(home, { recursive: true, force: true })
})

test('a Vivo folder the app cannot resolve refuses every run', { skip: process.platform === 'win32' }, async () => {
  const home = fakeHome()
  const vault = join(home, 'cofre')
  mkdirSync(join(vault, 'dentro'), { recursive: true })
  rmSync(join(home, 'notas', 'Vivo'), { recursive: true })
  symlinkSync(join(vault, 'dentro'), join(home, 'notas', 'Vivo'))
  chmodSync(vault, 0)
  try {
    assert.match(vivoBlock(join(home, 'proj'), [], home) ?? '', /não consegui/)
    assert.match((await vivoLinkBlock(join(home, 'proj'), home)) ?? '', /não consegui/)
  } finally {
    chmodSync(vault, 0o700)
    rmSync(home, { recursive: true, force: true })
  }
})

test('a shortcut whose target cannot be examined is refused', { skip: process.platform === 'win32' }, async () => {
  const home = fakeHome()
  mkdirSync(join(home, 'trancada', 'alvo'), { recursive: true })
  symlinkSync(join(home, 'trancada', 'alvo'), join(home, 'proj', 'atalho'))
  chmodSync(join(home, 'trancada'), 0)
  try {
    assert.match((await vivoLinkBlock(join(home, 'proj'), home)) ?? '', /não consegui/)
  } finally {
    chmodSync(join(home, 'trancada'), 0o700)
    rmSync(home, { recursive: true, force: true })
  }
})

// macOS reaches the same folder through a second path that realpath keeps as written
test('another path to the same folder is refused by its identity', { skip: process.platform !== 'darwin' }, async () => {
  const home = realpathSync(fakeHome())
  const other = join('/System/Volumes/Data', home)
  assert.ok(vivoBlock(join(other, 'notas', 'Vivo'), [], home))
  assert.ok(vivoBlock(join(other, 'notas'), [], home))
  assert.equal(vivoBlock(join(other, 'proj'), [], home), undefined)
  symlinkSync(join(other, 'notas', 'Vivo'), join(home, 'proj', 'firm'))
  assert.match((await vivoLinkBlock(join(home, 'proj'), home)) ?? '', /atalho/)
  rmSync(home, { recursive: true, force: true })
})

test('a workspace too big to check is refused', async () => {
  const home = fakeHome()
  for (const n of ['1', '2', '3']) mkdirSync(join(home, 'proj', n))
  assert.match((await vivoLinkBlock(join(home, 'proj'), home, 2)) ?? '', /grande demais/)
  rmSync(home, { recursive: true, force: true })
})

function fakeHome() {
  const home = mkdtempSync(join(tmpdir(), 'agy-home-'))
  mkdirSync(join(home, 'notas', 'Vivo', 'sub'), { recursive: true })
  mkdirSync(join(home, 'notas', 'VivoOutro'))
  mkdirSync(join(home, 'proj'))
  return home
}

test('a workspace that is, is inside or contains the Vivo folder is refused', () => {
  const home = fakeHome()
  const vivo = join(home, 'notas', 'Vivo')
  for (const cwd of [vivo, join(vivo, 'sub'), join(vivo, 'nova'), join(home, 'notas'), home, '/', join(home, 'NOTAS', 'vivo'), join(home, 'Notas')]) {
    assert.match(vivoBlock(cwd, [], home) ?? '', /Vivo/, cwd)
  }
  for (const cwd of [join(home, 'proj'), join(home, 'notas', 'VivoOutro')]) assert.equal(vivoBlock(cwd, [], home), undefined, cwd)
  rmSync(home, { recursive: true, force: true })
})

test('a shortcut to the folder is refused by its real path', () => {
  const home = fakeHome()
  symlinkSync(join(home, 'notas', 'Vivo'), join(home, 'atalho'))
  assert.ok(vivoBlock(join(home, 'atalho'), [], home))
  rmSync(home, { recursive: true, force: true })
})

test('when Vivo is itself a shortcut, the real folder is protected too', () => {
  const home = mkdtempSync(join(tmpdir(), 'agy-home-'))
  mkdirSync(join(home, 'notas'))
  mkdirSync(join(home, 'cofre'))
  symlinkSync(join(home, 'cofre'), join(home, 'notas', 'Vivo'))
  assert.equal(vivoDirs(home).length, 2)
  assert.ok(vivoBlock(join(home, 'cofre'), [], home))
  rmSync(home, { recursive: true, force: true })
})

// an attachment is a copy in the app's data folder: where it came from is unknown
test('no attachment goes to Gemini', () => {
  const home = fakeHome()
  const att = { id: '1', name: 'a.txt', kind: 'text' as const, mime: 'text/plain', size: 1, path: join(home, 'proj', 'a.txt') }
  assert.match(vivoBlock(join(home, 'proj'), [att], home) ?? '', /anexos/)
  rmSync(home, { recursive: true, force: true })
})

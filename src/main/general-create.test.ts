import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkCreate, createFolder } from './general-create.ts'

function setup(t: { after(f: () => void): void }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'brandy-create-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const userData = join(home, 'appdata-brandy')
  for (const d of ['notas/Vivo', 'Projects/cheia', 'Projects/vazia', 'Projects/lixo']) mkdirSync(join(home, d), { recursive: true })
  mkdirSync(userData)
  mkdirSync(join(root, 'fora'))
  writeFileSync(join(home, 'Projects/cheia/a.txt'), 'conteúdo')
  writeFileSync(join(home, 'Projects/lixo/.DS_Store'), '')
  writeFileSync(join(home, 'Projects/arquivo'), '')
  const dirs = { home, userData }
  const refused = (path: string) => assert.ok('error' in checkCreate(path, dirs), path)
  return { root, home, dirs, refused, at: (p: string) => join(home, p) }
}

test('refused: relative, outside the home, the home itself, and ".."', (t) => {
  const s = setup(t)
  for (const path of ['Projects/x', '~/x', join(s.root, 'fora/x'), s.home, s.root, `${s.home}/../fora/x`, `${s.home}-outra/x`]) s.refused(path)
})

test('refused: hidden folders, system folders and the app data', (t) => {
  const s = setup(t)
  for (const p of ['.ssh/x', 'Projects/.oculta', 'Library/x', 'AppData/Roaming/x', 'appdata-brandy', 'appdata-brandy/x']) s.refused(s.at(p))
})

test('refused: the notes and Vivo, however written', (t) => {
  const s = setup(t)
  for (const p of ['notas', 'notas/x', 'notas/Vivo', 'notas/Vivo/x', 'NOTAS/vivo/x', 'Projects/../notas/Vivo/x']) s.refused(s.at(p))
})

test('refused: shortcuts into Vivo, into the notes or out of the home', { skip: process.platform === 'win32' }, (t) => {
  const s = setup(t)
  symlinkSync(s.at('notas/Vivo'), s.at('Projects/atalho'))
  symlinkSync(join(s.root, 'fora'), s.at('Projects/sai'))
  symlinkSync(join(s.root, 'fora/ainda-nao'), s.at('Projects/quebrado'))
  for (const p of ['atalho', 'atalho/x', 'sai', 'sai/x', 'quebrado']) s.refused(s.at(`Projects/${p}`))
})

test('refused: notes kept elsewhere in the home', { skip: process.platform === 'win32' }, (t) => {
  const s = setup(t)
  rmSync(s.at('notas'), { recursive: true })
  mkdirSync(s.at('vault/Vivo'), { recursive: true })
  symlinkSync(s.at('vault'), s.at('notas'))
  for (const p of ['vault', 'vault/x', 'vault/Vivo/x']) s.refused(s.at(p))
})

test('refused: a folder with content, a file, and a path through a file', (t) => {
  const s = setup(t)
  for (const p of ['Projects/cheia', 'Projects/arquivo', 'Projects/arquivo/x']) s.refused(s.at(p))
})

test('accepted: new, empty, or holding only what the system leaves', (t) => {
  const s = setup(t)
  assert.deepEqual(checkCreate(s.at('Projects/nova'), s.dirs), { path: s.at('Projects/nova'), exists: false })
  for (const p of ['Projects/vazia', 'Projects/lixo']) assert.deepEqual(checkCreate(s.at(p), s.dirs), { path: s.at(p), exists: true })
  assert.equal(existsSync(s.at('Projects/nova')), false)
})

test('createFolder makes nested folders and never changes what is there', (t) => {
  const s = setup(t)
  assert.deepEqual(createFolder(s.at('a/b/c'), s.dirs), { path: s.at('a/b/c') })
  assert.deepEqual(readdirSync(s.at('a/b/c')), [])
  assert.deepEqual(createFolder(s.at('Projects/lixo'), s.dirs), { path: s.at('Projects/lixo') })
  assert.deepEqual(readdirSync(s.at('Projects/lixo')), ['.DS_Store'])
  assert.ok('error' in createFolder(s.at('Projects/cheia'), s.dirs))
  assert.equal(readFileSync(s.at('Projects/cheia/a.txt'), 'utf8'), 'conteúdo')
  assert.ok('error' in createFolder(s.at('notas/Vivo/x'), s.dirs))
  assert.equal(existsSync(s.at('notas/Vivo/x')), false)
})

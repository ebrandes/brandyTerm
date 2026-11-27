import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addedRoot, installAdded, listAdded, removeAdded, sanitizeName } from './store.ts'
import { link, put, tmp } from './fixtures.ts'

const NONE = new Set<string>()
const pkg = () => put(tmp(), { '.claude-plugin/plugin.json': { name: 'Meu Plugin' }, 'commands/a.md': 'a', '.git/config': 'g', 'node_modules/x.js': '' })
const meta = { kind: 'plugin' as const, origin: 'https://github.com/a/b', commit: 'abc' }

test('copies without .git, node_modules or links and registers it', (t) => {
  const data = tmp()
  const dir = pkg()
  const linked = link(tmp(), join(dir, 'atalho'))
  const rec = installAdded(data, { ...meta, dir, name: 'Meu Plugin' }, NONE)
  assert.equal(rec.id, 'meu-plugin@brandyterm')
  assert.equal(rec.dir, join(addedRoot(data), 'meu-plugin'))
  assert.ok(existsSync(join(rec.dir, 'commands', 'a.md')))
  for (const gone of ['.git', 'node_modules']) assert.equal(existsSync(join(rec.dir, gone)), false)
  if (linked) assert.equal(existsSync(join(rec.dir, 'atalho')), false)
  else t.diagnostic('sem symlink nesta máquina')
  assert.equal(JSON.parse(readFileSync(join(rec.dir, '.claude-plugin', 'plugin.json'), 'utf8')).name, 'meu-plugin')
  assert.deepEqual(listAdded(data).map((r) => [r.id, r.origem, r.commit]), [[rec.id, meta.origin, 'abc']])
})

test('a loose skill and a package without manifest get a generated one', () => {
  const data = tmp()
  const skill = put(tmp(), { 'SKILL.md': 's', 'run.sh': '' })
  const a = installAdded(data, { ...meta, kind: 'skill', dir: skill, name: 'solta' }, NONE)
  assert.ok(existsSync(join(a.dir, 'skills', 'solta', 'SKILL.md')))
  assert.equal(JSON.parse(readFileSync(join(a.dir, '.claude-plugin', 'plugin.json'), 'utf8')).name, 'solta')
  const bare = put(tmp(), { 'x/pdf/SKILL.md': 'p' })
  const b = installAdded(data, { ...meta, dir: bare, name: 'docs', extra: { skills: ['./x/pdf'], source: './', strict: false } }, NONE)
  const m = JSON.parse(readFileSync(join(b.dir, '.claude-plugin', 'plugin.json'), 'utf8'))
  assert.deepEqual([m.name, m.skills, m.source, m.strict], ['docs', ['./x/pdf'], undefined, undefined])
})

test('hostile, reserved and repeated names are refused', () => {
  const data = tmp()
  assert.equal(sanitizeName('../../.claude'), 'claude')
  assert.equal(sanitizeName('..'), null)
  assert.throws(() => installAdded(data, { ...meta, dir: pkg(), name: '///' }, NONE), /Nome/)
  assert.throws(() => installAdded(data, { ...meta, dir: pkg(), name: 'RTK' }, new Set(['rtk'])), /já existe/i)
  installAdded(data, { ...meta, dir: pkg(), name: 'x' }, NONE)
  assert.throws(() => installAdded(data, { ...meta, dir: pkg(), name: 'x' }, NONE), /já está instalado/)
})

test('removes only what is inside the store', () => {
  const data = tmp()
  const rec = installAdded(data, { ...meta, dir: pkg(), name: 'x' }, NONE)
  const keep = put(join(data, 'vizinho'), { 'a.txt': 'a' })
  for (const bad of ['../vizinho@brandyterm', '..@brandyterm', 'x@outra', 'y@brandyterm']) {
    assert.throws(() => removeAdded(data, bad))
  }
  assert.ok(existsSync(keep))
  removeAdded(data, rec.id)
  assert.equal(existsSync(rec.dir), false)
  assert.deepEqual(listAdded(data), [])
})

test('a tampered registry neither escapes the store nor gets overwritten', () => {
  const data = tmp()
  put(addedRoot(data), { 'registry.json': [{ id: '../x@brandyterm', nome: '../x', origem: 'o' }] })
  assert.deepEqual(listAdded(data), [])
  put(addedRoot(data), { 'registry.json': '{ quebrado' })
  assert.throws(() => installAdded(data, { ...meta, dir: pkg(), name: 'x' }, NONE), /registro/)
  assert.equal(readFileSync(join(addedRoot(data), 'registry.json'), 'utf8'), '{ quebrado')
})

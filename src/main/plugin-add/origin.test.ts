import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { parseAddOrigin } from './origin.ts'

const HOME = '/home/ana'
const parse = (s: string) => parseAddOrigin(s, HOME)

test('GitHub: https URL, dono/repo and a /tree/ path', () => {
  assert.deepEqual(parse('https://github.com/EL4CTEO/fast-anything'), { kind: 'github', owner: 'EL4CTEO', repo: 'fast-anything' })
  assert.deepEqual(parse(' anthropics/skills.git '), { kind: 'github', owner: 'anthropics', repo: 'skills' })
  assert.deepEqual(parse('https://github.com/a/b/tree/main/skills/x'), { kind: 'github', owner: 'a', repo: 'b', ref: 'main', sub: 'skills/x' })
})

test('local folder: Mac, Windows, home and a quoted "Copy as path"', () => {
  assert.deepEqual(parse('/Users/ana/meu plugin'), { kind: 'folder', path: '/Users/ana/meu plugin' })
  assert.deepEqual(parse('C:\\Users\\ana\\plugin'), { kind: 'folder', path: 'C:\\Users\\ana\\plugin' })
  assert.deepEqual(parse('"D:\\x\\plugin"'), { kind: 'folder', path: 'D:\\x\\plugin' })
  assert.deepEqual(parse('~/plugins/x'), { kind: 'folder', path: join(HOME, 'plugins/x') })
})

test('marketplace id name@store', () => {
  assert.deepEqual(parse('superpowers@claude-plugins-official'), { kind: 'market', name: 'superpowers', market: 'claude-plugins-official' })
})

test('invalid origins answer an error', () => {
  const bad = ['', '   ', 'ftp://example.com/x', 'javascript:alert(1)', 'file:///etc', 'ext::sh -c id', './plugin', '../x',
    'plugin', 'https://gitlab.com/a/b', 'http://github.com/a/b', 'git@github.com:a/b.git', 'a@..', '\\\\server\\share',
    'https://github.com/a/b/tree/-x', '-a/b', 'a/-b', '~outro/x']
  for (const s of bad) assert.ok('erro' in parse(s), `devia recusar: ${s}`)
})

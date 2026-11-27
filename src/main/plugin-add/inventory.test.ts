import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { inventory } from './inventory.ts'
import { executable, FULL, link, put, tmp } from './fixtures.ts'

test('lists hooks, servers, commands, agents, skills and scripts: high risk', () => {
  const dir = put(tmp(), FULL)
  executable(dir, 'bin/ferramenta')
  const inv = inventory(dir)
  assert.equal(inv.name, 'completo')
  assert.equal(inv.version, '1.2.0')
  assert.deepEqual(inv.hooks, [
    { event: 'SessionStart', command: 'sh hooks/start.sh' },
    { event: 'Stop', command: 'prompt: resuma' },
  ])
  assert.deepEqual(inv.mcp, [{ name: 'fast', command: 'fast-anything mcp' }])
  assert.deepEqual(inv.lsp, [{ name: 'go', command: 'gopls serve' }])
  assert.deepEqual(inv.commands, ['rodar'])
  assert.deepEqual(inv.agents, ['revisor'])
  assert.deepEqual(inv.skills, ['uma'])
  assert.deepEqual(inv.scripts, ['bin/ferramenta', 'scripts/setup.py'])
  assert.deepEqual(inv.inline, ['commands/rodar.md', 'skills/uma/SKILL.md'])
  assert.ok(inv.warnings.some((w) => w.includes('node_modules')))
  assert.equal(inv.risk, 'alto')
})

test('markdown only is low risk; scripts raise it to medium', () => {
  const dir = put(tmp(), { 'skills/a/SKILL.md': 'a' })
  assert.equal(inventory(dir).risk, 'baixo')
  put(dir, { 'skills/a/rodar.ps1': 'x' })
  assert.equal(inventory(dir).risk, 'medio')
})

test('a link that leaves the package is reported and is high risk', (t) => {
  const outside = put(tmp(), { 'segredo.txt': 's' })
  const dir = put(tmp(), { 'skills/a/SKILL.md': 'a' })
  if (!link(join(outside, 'segredo.txt'), join(dir, 'atalho'))) return t.skip('sem symlink nesta máquina')
  link('skills/a/SKILL.md', join(dir, 'interno'))
  const inv = inventory(dir)
  assert.equal(inv.links.length, 1)
  assert.match(inv.links[0], /^atalho → /)
  assert.equal(inv.risk, 'alto')
})

test('a manifest path outside the package is not read', () => {
  const dir = put(tmp(), { '.claude-plugin/plugin.json': { name: 'x', hooks: '../fora.json', mcpServers: '/etc/passwd' } })
  const inv = inventory(dir)
  assert.deepEqual(inv.hooks, [])
  assert.equal(inv.warnings.filter((w) => w.includes('fora do pacote')).length, 2)
})

test('a loose skill and the extra fields of a marketplace entry', () => {
  const solta = put(tmp(), { 'SKILL.md': '---\nname: solta\ndescription: faz algo\n---\n', 'run.sh': '' })
  const inv = inventory(solta, { name: 'solta', skill: true })
  assert.deepEqual(inv.skills, ['solta'])
  assert.equal(inv.description, 'faz algo')
  assert.deepEqual(inv.scripts, ['run.sh'])
  const semManifesto = put(tmp(), { 'x/pdf/SKILL.md': 'p' })
  const e = inventory(semManifesto, { name: 'docs', extra: { skills: ['./x/pdf'], mcpServers: { m: { url: 'https://m' } } } })
  assert.equal(e.name, 'docs')
  assert.deepEqual(e.skills, ['pdf'])
  assert.deepEqual(e.mcp, [{ name: 'm', command: 'https://m' }])
})

test('unreadable JSON becomes a warning and counts as hooks that could not be read', () => {
  const dir = put(tmp(), { 'hooks/hooks.json': '{ quebrado' })
  const inv = inventory(dir, { name: 'q' })
  assert.ok(inv.warnings.some((w) => w.includes('hooks/hooks.json')))
  assert.equal(inv.risk, 'alto')
})

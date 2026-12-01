import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { discoverCommands } from './commands.ts'

const base = mkdtempSync(join(tmpdir(), 'commands-'))
after(() => rmSync(base, { recursive: true, force: true }))

function file(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

const skill = (name: string) => `---\nname: ${name}\ndescription: faz ${name}\n---\ncorpo\n`

function plugin(dir: string, manifest: object | null, skills: Record<string, string>): string {
  const root = join(base, dir)
  if (manifest) file(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify(manifest))
  for (const [rel, text] of Object.entries(skills)) file(join(root, rel, 'SKILL.md'), text)
  return root
}

const skillNames = (dirs: string[], project: string | null = null) =>
  discoverCommands(dirs, project)
    .filter((c) => c.skill)
    .map((c) => c.name)
    .sort()

test('skills declaradas no manifesto são achadas em subpastas; as não declaradas ficam de fora', () => {
  const root = plugin(
    'matt',
    { name: 'matt', skills: ['./skills/engineering/tdd', './skills/productivity/grilling/', './skills/sumiu'] },
    {
      'skills/engineering/tdd': skill('tdd'),
      'skills/productivity/grilling': '---\ndescription: sem nome\n---\n',
      'skills/deprecated/velha': skill('velha')
    }
  )
  assert.deepEqual(skillNames([root]), ['matt:grilling', 'matt:tdd'])
  assert.equal(discoverCommands([root], null).find((c) => c.name === 'matt:tdd')?.description, 'faz tdd')
})

test('manifesto com skills em texto, fora de skills/, soma com as de skills/<nome>', () => {
  const root = plugin('extra', { name: 'extra', skills: './outras/uma' }, { 'outras/uma': skill('uma'), 'skills/duas': skill('duas') })
  assert.deepEqual(skillNames([root]), ['extra:duas', 'extra:uma'])
})

test('plugin sem manifesto e skills do projeto continuam como antes', () => {
  const root = plugin('solto', null, { 'skills/a': skill('a') })
  plugin('projeto/.claude', null, { 'skills/b': skill('b') })
  assert.deepEqual(skillNames([root], join(base, 'projeto')), ['b', 'solto:a'])
})

test('skill com disable-model-invocation continua no "/", mas não conta como skill que o agente carrega', () => {
  const root = plugin('manual', { name: 'manual', skills: ['./skills/x/so-usuario'] }, {
    'skills/x/so-usuario': '---\nname: so-usuario\ndisable-model-invocation: true\n---\n'
  })
  assert.deepEqual(skillNames([root]), [])
  assert.ok(discoverCommands([root], null).some((c) => c.name === 'manual:so-usuario'))
})

test('skill declarada e também em skills/<nome> aparece uma vez', () => {
  const root = plugin('dup', { name: 'dup', skills: ['./skills/a', './skills/a'] }, { 'skills/a': skill('a') })
  assert.deepEqual(skillNames([root]), ['dup:a'])
})

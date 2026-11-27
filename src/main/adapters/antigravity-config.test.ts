import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectConfigBlock } from './antigravity-config.ts'

function folder() {
  const root = mkdtempSync(join(tmpdir(), 'agy-cfg-'))
  const put = (path: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), '{}')
  }
  return { root, put, clean: () => rmSync(root, { recursive: true, force: true }) }
}

// seen in agy 1.5.18: these run commands even with command(*) and mcp(*) denied
for (const file of ['.agents/hooks.json', '.agent/mcp_config.json', '_agents/plugins/x/hooks.json', '_agent/hooks.json', '.Agents/hooks.json', '.agents/skills.json']) {
  test(`a project with ${file} is refused`, () => {
    const f = folder()
    f.put(file)
    assert.match(projectConfigBlock(f.root) ?? '', /executa comandos/)
    f.clean()
  })
}

test('instructions alone are allowed', () => {
  const f = folder()
  for (const file of ['.agents/skills/a/SKILL.md', '.agents/rules/r.md', '.agents/workflows/w.md', '.agents/AGENTS.md', '.agents/.DS_Store', 'AGENTS.md', 'hooks.json']) f.put(file)
  assert.equal(projectConfigBlock(f.root), undefined)
  f.clean()
})

test('agy also reads the folders above, up to the git root', () => {
  const f = folder()
  f.put('repo/.agents/hooks.json')
  f.put('repo/sub/deep/x.txt')
  const deep = join(f.root, 'repo', 'sub', 'deep')
  // without git every folder above counts
  assert.match(projectConfigBlock(deep) ?? '', /executa comandos/)
  f.put('repo/.git/HEAD')
  assert.match(projectConfigBlock(deep) ?? '', /executa comandos/)
  // a marker that is not a repository does not end the walk
  mkdirSync(join(deep, '.git'))
  assert.match(projectConfigBlock(deep) ?? '', /executa comandos/)
  writeFileSync(join(f.root, 'repo', 'sub', '.git'), 'lixo')
  assert.match(projectConfigBlock(deep) ?? '', /executa comandos/)
  // a repository of its own below: agy stops at its root
  f.put('repo/sub/deep/.git/HEAD')
  assert.equal(projectConfigBlock(deep), undefined)
  // a worktree has a .git file pointing at its repository data
  rmSync(join(deep, '.git'), { recursive: true })
  writeFileSync(join(deep, '.git'), `gitdir: ${join(f.root, 'repo', '.git')}\n`)
  assert.equal(projectConfigBlock(deep), undefined)
  f.clean()
})

// APFS folds characters that a regular expression does not (long s is an s)
test('a config folder the disk reads as .agents is refused, however it is spelled', { skip: process.platform !== 'darwin' }, () => {
  for (const name of ['.agent\u017f', '_agent\u017f']) {
    const f = folder()
    f.put(`${name}/hooks.json`)
    assert.match(projectConfigBlock(f.root) ?? '', /executa comandos/, name)
    f.clean()
  }
})

test('a config folder behind a shortcut or that cannot be listed is refused', { skip: process.platform === 'win32' }, () => {
  const f = folder()
  f.put('other/hooks.json')
  f.put('proj/x.txt')
  symlinkSync(join(f.root, 'other'), join(f.root, 'proj', '.agents'))
  assert.ok(projectConfigBlock(join(f.root, 'proj')))
  chmodSync(join(f.root, 'other'), 0o100)
  assert.ok(projectConfigBlock(join(f.root, 'proj')))
  chmodSync(join(f.root, 'other'), 0o700)
  f.clean()
})

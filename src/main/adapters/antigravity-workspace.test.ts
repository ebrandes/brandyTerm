import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { workspaceVivoBlock } from './antigravity-workspace.ts'
import { agyArgs } from './antigravity-args.ts'

/** a fake home: never the real notes */
function setup(t: { after: (fn: () => void) => void }) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'agy-ws-')))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const vivo = join(home, 'notas', 'Vivo')
  mkdirSync(vivo, { recursive: true })
  writeFileSync(join(vivo, 'falso.md'), 'falso')
  const file = (path: string, text = '') => {
    mkdirSync(dirname(join(home, path)), { recursive: true })
    writeFileSync(join(home, path), text)
  }
  const repo = (path: string) => file(join(path, '.git', 'HEAD'), 'ref: x')
  const dir = (path: string) => (mkdirSync(join(home, path), { recursive: true }), join(home, path))
  return { home, vivo, file, repo, dir }
}

test('instructions at the git root that lead to Vivo refuse a thread in a subfolder', async (t) => {
  const s = setup(t)
  s.repo('proj')
  const sub = s.dir('proj/src')
  assert.equal(await workspaceVivoBlock(sub, s.home), undefined)
  symlinkSync(join(s.vivo, 'falso.md'), join(s.home, 'proj', 'AGENTS.md'))
  assert.match((await workspaceVivoBlock(sub, s.home))!, /Vivo/)
})

test('rules at the git root that are a shortcut to Vivo refuse too', async (t) => {
  const s = setup(t)
  s.repo('proj')
  s.dir('proj/.agents')
  symlinkSync(s.vivo, join(s.home, 'proj', '.agents', 'rules'))
  assert.match((await workspaceVivoBlock(s.dir('proj/src'), s.home))!, /Vivo/)
})

test('a repository that holds Vivo is refused from any of its folders', async (t) => {
  const s = setup(t)
  s.repo('notas')
  assert.match((await workspaceVivoBlock(s.dir('notas/Pessoal'), s.home))!, /reposit/)
  rmSync(join(s.home, 'notas', '.git'), { recursive: true })
  s.repo('.')
  assert.match((await workspaceVivoBlock(s.dir('solto'), s.home))!, /reposit/)
})

test('without git, instructions above the folder are checked, the rest of the parents is not', async (t) => {
  const s = setup(t)
  const sub = s.dir('a/b')
  // a plain folder under the home, which contains Vivo, still runs
  assert.equal(await workspaceVivoBlock(sub, s.home), undefined)
  symlinkSync(join(s.vivo, 'falso.md'), join(s.home, 'a', 'GEMINI.md'))
  assert.match((await workspaceVivoBlock(sub, s.home))!, /Vivo/)
  rmSync(join(s.home, 'a', 'GEMINI.md'))
  symlinkSync(s.vivo, join(s.dir('a/.agents'), 'rules'))
  assert.match((await workspaceVivoBlock(sub, s.home))!, /Vivo/)
  rmSync(join(s.home, 'a', '.agents'), { recursive: true })
  symlinkSync(s.vivo, join(s.home, 'a', '.agents'))
  assert.match((await workspaceVivoBlock(sub, s.home))!, /Vivo/)
})

test('a model or a conversation that reads as a flag never reaches the command line', () => {
  for (const bad of ['--dangerously-skip-permissions', '-x', 'a b']) {
    assert.throws(() => agyArgs({ model: bad }))
    assert.throws(() => agyArgs({ sessionId: bad }))
  }
  assert.ok(agyArgs({ model: 'gemini-4-neon-low', sessionId: '1f0c-ab_2' }).includes('1f0c-ab_2'))
})

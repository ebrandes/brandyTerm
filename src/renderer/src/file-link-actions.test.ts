import test from 'node:test'
import assert from 'node:assert/strict'
import { clickAction, revealLabel } from './file-link-actions.ts'

const file = (rel: string | undefined, canOpen = true) => ({ path: '/p/x', kind: 'file' as const, rel, canOpen })

test('a project file the viewer can show opens in it', () => {
  for (const rel of ['a.md', 'b/c.MP4', 'capas/A.jpg', 'x.html', 'legenda.srt', 'descricao.txt', 'src/a.ts', 'run.sh', 'd.mmd', 'e.svg'])
    assert.equal(clickAction(file(rel)), 'viewer', rel)
})

test('what the viewer cannot show goes to the default app, or only to its folder', () => {
  assert.equal(clickAction(file('a.pdf')), 'open')
  assert.equal(clickAction(file('a.mp3')), 'open')
  assert.equal(clickAction(file(undefined)), 'open')
  assert.equal(clickAction(file('a.zip', false)), 'reveal')
  assert.equal(clickAction(file(undefined, false)), 'reveal')
})

test('folders open as folders, bundles are only revealed', () => {
  assert.equal(clickAction({ path: '/p/d', kind: 'dir', rel: 'd', canOpen: true }), 'open')
  assert.equal(clickAction({ path: '/p/X.app', kind: 'dir', canOpen: false }), 'reveal')
})

test('the reveal label names the platform’s file manager', () => {
  assert.equal(revealLabel('darwin'), 'Mostrar no Finder')
  assert.equal(revealLabel('win32'), 'Mostrar no Explorer')
  assert.equal(revealLabel('linux'), 'Mostrar na pasta')
})

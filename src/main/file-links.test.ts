import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkOpen, cleanPath, existingPath, resolvePaths } from './file-links.ts'

function fixture() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'file-links-')))
  const root = join(base, 'projeto')
  const video = join(root, 'br', 'gta', 'out')
  for (const d of [video, join(root, 'br', 'gta', 'publicar'), join(root, 'br', 'gta', 'capas'), join(base, 'fora'), join(root, 'X.app')])
    mkdirSync(d, { recursive: true })
  const put = (rel: string, body: string | Buffer = 'x') => {
    writeFileSync(join(base, rel), body)
    return join(base, rel)
  }
  put('projeto/br/gta/out/video.mp4')
  put('projeto/br/gta/publicar/PUBLICAR.md')
  put('projeto/br/gta/capas/A.jpg')
  put('projeto/README.md')
  put('fora/nota.txt')
  return { base, root, video: join(video, 'video.mp4'), put }
}

test('cleans input: only local paths pass', () => {
  assert.equal(cleanPath('~/a/../b.md', '/home/ana'), join('/home/ana', 'b.md'))
  assert.equal(cleanPath('a/./b.md', '/home/ana'), join('a', 'b.md'))
  for (const bad of ['', 'a\0b', 'file:///etc/passwd', 'https://a.com', '//host/share/a', '\\\\host\\share', 'a\nb', 'x'.repeat(2000), 42, null])
    assert.equal(cleanPath(bad, '/home/ana'), null, String(bad))
})

test('links only what exists: from the project folder', () => {
  const f = fixture()
  const [readme, none] = resolvePaths(f.root, ['README.md', 'nao-existe.md'], f.base)
  assert.deepEqual(readme, { path: join(f.root, 'README.md'), kind: 'file', rel: 'README.md', canOpen: true })
  assert.equal(none, null)
  assert.deepEqual(resolvePaths(f.root, ['publicar/PUBLICAR.md'], f.base), [null])
})

test('without a project folder only absolute and home paths resolve', () => {
  const f = fixture()
  const out = resolvePaths(null, ['README.md', f.video, '~/fora/nota.txt', 'capas/A.jpg'], f.base)
  assert.equal(out[0], null)
  assert.deepEqual(out[1], { path: f.video, kind: 'file', canOpen: true })
  assert.equal(out[2]?.path, join(f.base, 'fora', 'nota.txt'))
  // relative ones still follow a folder cited earlier
  assert.equal(out[3]?.path, join(f.root, 'br', 'gta', 'capas', 'A.jpg'))
})

test('resolves relative paths from the folder cited earlier in the message, and the folders above it', () => {
  const f = fixture()
  const out = resolvePaths(f.root, [f.video, 'publicar/PUBLICAR.md', 'capas/A.jpg', 'video.mp4'], f.base)
  assert.deepEqual(out.map((r) => r?.rel), ['br/gta/out/video.mp4', 'br/gta/publicar/PUBLICAR.md', 'br/gta/capas/A.jpg', 'br/gta/out/video.mp4'])
})

test('a folder cited only later does not count', () => {
  const f = fixture()
  assert.equal(resolvePaths(f.root, ['capas/A.jpg', f.video], f.base)[0], null)
})

test('outside the project: resolved, without a project-relative path', () => {
  const f = fixture()
  const [a, b] = resolvePaths(f.root, [join(f.base, 'fora', 'nota.txt'), '../fora'], f.base)
  assert.equal(a?.rel, undefined)
  assert.equal(a?.canOpen, true)
  assert.equal(b?.kind, 'dir')
})

test('a link inside the project pointing out of it is not treated as a project file', () => {
  const f = fixture()
  symlinkSync(join(f.base, 'fora', 'nota.txt'), join(f.root, 'atalho.txt'))
  const [r] = resolvePaths(f.root, ['atalho.txt'], f.base)
  assert.equal(r?.rel, undefined)
  assert.equal(r?.path, join(f.base, 'fora', 'nota.txt'))
})

test('open with the default app: documents and media only', () => {
  const f = fixture()
  for (const ok of ['a.md', 'a.PDF', 'a.srt', 'a.mp4', 'a.png', 'a.docx', 'a.ts', 'a.html'])
    assert.equal(checkOpen(f.put(`fora/${ok}`), f.base).ok, true, ok)
  for (const bad of ['a.sh', 'a.command', 'a.exe', 'a.bat', 'a.cmd', 'a.ps1', 'a.js', 'a.py', 'a.jar', 'a.scpt', 'a.desktop', 'a.lnk', 'a.docm', 'a.terminal', 'a.webloc', 'binario'])
    assert.equal(checkOpen(f.put(`fora/${bad}`), f.base).ok, false, bad)
})

test('open refuses executables disguised by name, app bundles and shortcuts to scripts', () => {
  const f = fixture()
  assert.equal(checkOpen(f.put('fora/s.txt', '#!/bin/sh\necho'), f.base).ok, false)
  assert.equal(checkOpen(f.put('fora/m.png', Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0])), f.base).ok, false)
  assert.equal(checkOpen(f.put('fora/w.pdf', 'MZ\x90\x00'), f.base).ok, false)
  assert.equal(checkOpen(join(f.root, 'X.app'), f.base).ok, false)
  const script = f.put('fora/real.command')
  chmodSync(script, 0o755)
  symlinkSync(script, join(f.base, 'fora', 'inocente.md'))
  assert.equal(checkOpen(join(f.base, 'fora', 'inocente.md'), f.base).ok, false)
})

test('open takes an existing absolute path; plain folders open', () => {
  const f = fixture()
  assert.deepEqual(checkOpen(f.video, f.base), { ok: true, path: f.video })
  assert.deepEqual(checkOpen(f.root, f.base), { ok: true, path: f.root })
  assert.equal(checkOpen('README.md', f.base).ok, false)
  assert.equal(checkOpen(join(f.base, 'sumiu.md'), f.base).ok, false)
  assert.equal(existingPath(join(f.base, 'sumiu.md'), f.base), null)
  assert.equal(existingPath(join(f.root, 'X.app'), f.base), join(f.root, 'X.app'))
})

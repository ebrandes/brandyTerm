import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_ARTIFACT, artifactKind, parseArtifactUrl, parseCitedUrl, readArtifact, resolveInside, servedFile, textContentType, wantsThumb } from './artifact-read.ts'

function fixture() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'brandy-art-')))
  const root = join(base, 'proj')
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'a.md'), '# Olá')
  writeFileSync(join(base, 'outside.md'), 'segredo')
  try {
    symlinkSync(join(base, 'outside.md'), join(root, 'link.md'))
  } catch (e) {
    // Windows without symlink privilege: the link is absent, which resolveInside also refuses
    if (process.platform !== 'win32') throw e
  }
  return { base, root }
}

test('artifactKind picks the renderer by extension', () => {
  assert.equal(artifactKind('a/b.md').kind, 'md')
  assert.equal(artifactKind('a/b.markdown').kind, 'md')
  assert.equal(artifactKind('x.mmd').kind, 'mermaid')
  assert.equal(artifactKind('x.mermaid').kind, 'mermaid')
  assert.equal(artifactKind('x.HTML').kind, 'html')
  assert.equal(artifactKind('x.htm').kind, 'html')
  assert.equal(artifactKind('x.svg').kind, 'svg')
  assert.deepEqual(artifactKind('x.ts'), { kind: 'code', lang: 'ts' })
  assert.deepEqual(artifactKind('Makefile'), { kind: 'code', lang: undefined })
})

test('resolveInside refuses escapes, symlinks out and missing files', () => {
  const { root } = fixture()
  assert.equal(resolveInside(root, 'docs/a.md'), join(root, 'docs', 'a.md'))
  assert.equal(resolveInside(root, '../outside.md'), null)
  assert.equal(resolveInside(root, 'link.md'), null)
  assert.equal(resolveInside(root, 'nope.md'), null)
  assert.equal(resolveInside(root, ''), null)
  assert.equal(resolveInside(join(root, 'missing-root'), 'a.md'), null)
})

test('readArtifact reads, reports missing and too-big files', () => {
  const { root } = fixture()
  assert.deepEqual(readArtifact(root, 'docs/a.md'), { kind: 'md', text: '# Olá' })
  assert.deepEqual(readArtifact(root, 'gone.md'), { kind: 'missing' })
  assert.deepEqual(readArtifact(root, 'link.md'), { kind: 'missing' })
  writeFileSync(join(root, 'big.txt'), Buffer.alloc(MAX_ARTIFACT + 1))
  assert.deepEqual(readArtifact(root, 'big.txt'), { kind: 'too-big', size: 2097153 })
})

test('textContentType declares utf-8 for text artifacts served to the iframe', () => {
  assert.equal(textContentType('a/p.html'), 'text/html; charset=utf-8')
  assert.equal(textContentType('p.HTM'), 'text/html; charset=utf-8')
  assert.equal(textContentType('x.svg'), 'image/svg+xml; charset=utf-8')
  assert.equal(textContentType('x.png'), null)
})

// chmod 000 does not block reads on Windows (POSIX-only behavior)
test('readArtifact reads an unreadable file as missing instead of throwing', { skip: process.platform === 'win32' }, () => {
  const { root } = fixture()
  writeFileSync(join(root, 'locked.md'), 'x')
  chmodSync(join(root, 'locked.md'), 0o000)
  try {
    assert.deepEqual(readArtifact(root, 'locked.md'), { kind: 'missing' })
  } finally {
    chmodSync(join(root, 'locked.md'), 0o644)
  }
})

test('readArtifact returns media without reading it or capping its size', () => {
  const { root } = fixture()
  writeFileSync(join(root, 'big.mp4'), Buffer.alloc(MAX_ARTIFACT + 10))
  writeFileSync(join(root, 'a.png'), Buffer.alloc(4))
  assert.deepEqual(readArtifact(root, 'big.mp4'), { kind: 'video', size: MAX_ARTIFACT + 10 })
  assert.deepEqual(readArtifact(root, 'a.png'), { kind: 'image', size: 4 })
  writeFileSync(join(root, 'a.mp3'), Buffer.alloc(3))
  assert.deepEqual(readArtifact(root, 'a.mp3'), { kind: 'audio', size: 3 })
})

test('parseArtifactUrl splits project and path, null on anything malformed', () => {
  assert.deepEqual(parseArtifactUrl('brandy-art://p/proj%201/docs/a%20b.md'), ['proj 1', 'docs/a b.md'])
  assert.deepEqual(parseArtifactUrl('brandy-art://p/x/a%2F..%2Fb.md'), ['x', 'a/../b.md'])
  assert.equal(parseArtifactUrl('brandy-art://p/x/%FF.png'), null)
  assert.equal(parseArtifactUrl('brandy-art://q/x/a.md'), null)
  assert.equal(parseArtifactUrl('brandy-art://p/x'), null)
  assert.equal(parseArtifactUrl('not a url'), null)
})

test('cited media URLs carry ids only: no path can be asked for', () => {
  assert.deepEqual(parseCitedUrl('brandy-art://m/proj%201/t1/abc-1?v=2'), ['proj 1', 't1', 'abc-1'])
  for (const url of ['brandy-art://m/p/t', 'brandy-art://m/p/t/a/b', 'brandy-art://m/p/t/C%3A%5Cx.png', 'brandy-art://m/p/t/..%2Fx', 'brandy-art://p/p/t/a', 'nada'])
    assert.equal(parseCitedUrl(url), null, url)
  assert.equal(wantsThumb('brandy-art://p/x/a.png?thumb=160&v=1'), true)
  assert.equal(wantsThumb('brandy-art://p/x/a.png?v=1'), false)
  assert.deepEqual(parseArtifactUrl('brandy-art://p/x/a.png?thumb=160'), ['x', 'a.png'])
})

test('servedFile reads inside the project folder or what the cited list answers, nothing else', () => {
  const { root } = fixture()
  const asked: string[][] = []
  const cited = (...ids: string[]) => (asked.push(ids), null)
  assert.equal(servedFile('brandy-art://p/x/docs/a.md', () => root, cited), join(root, 'docs', 'a.md'))
  assert.equal(servedFile('brandy-art://p/x/%2E%2E%2Foutside.md', () => root, cited), null)
  assert.equal(servedFile('brandy-art://p/x/docs/a.md', () => null, cited), null)
  assert.equal(servedFile('brandy-art://m/x/t/id', () => root, cited), null)
  assert.deepEqual(asked, [['x', 't', 'id']])
})

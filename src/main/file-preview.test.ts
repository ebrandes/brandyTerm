import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openPreview, previewFile } from './file-preview.ts'

function fixture() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'file-preview-')))
  mkdirSync(join(base, 'docs', 'img'), { recursive: true })
  const put = (rel: string, body: string | Buffer = 'x') => {
    writeFileSync(join(base, rel), body)
    return join(base, rel)
  }
  return { base, put }
}

test('any file on disk gets a preview: markdown, text without extension, utf-16, pdf, media', () => {
  const { put } = fixture()
  assert.deepEqual(openPreview(put('docs/PLANO.md', '# Plano'))?.content, { kind: 'md', text: '# Plano' })
  assert.deepEqual(openPreview(put('docs/LICENSE', 'texto'))?.content, { kind: 'code', text: 'texto' })
  assert.deepEqual(openPreview(put('docs/log.txt', Buffer.from('\ufeffolá', 'utf16le')))?.content, { kind: 'code', text: 'olá', lang: 'txt' })
  assert.equal(openPreview(put('docs/a.pdf', '%PDF-1.4'))?.content.kind, 'pdf')
  assert.equal(openPreview(put('docs/a.png'))?.content.kind, 'image')
})

test('what cannot be shown says so: binary files, folders; missing and unsafe input give nothing', () => {
  const { base, put } = fixture()
  const zip = openPreview(put('docs/a.zip', Buffer.from([80, 75, 3, 4, 0, 0, 1])))
  assert.equal(zip?.content.kind, 'none')
  assert.equal(zip?.canOpen, false)
  const dir = openPreview(join(base, 'docs'))
  assert.deepEqual([dir?.content, dir?.url], [{ kind: 'none', size: 0, folder: true }, ''])
  for (const bad of [join(base, 'nada.md'), 'docs/a.md', '//host/share/a.md', 'file:///etc/passwd', 42]) assert.equal(openPreview(bad), null, String(bad))
})

test('the address serves the previewed file and the media of its folder, nothing else', () => {
  const { base, put } = fixture()
  const md = put('docs/a b.md', '# x')
  const image = put('docs/img/x.png')
  put('docs/segredo.txt')
  put('fora.png')
  const url = openPreview(md)!.url
  assert.match(url, /^brandy-art:\/\/f\/[0-9a-f-]{36}\/a%20b\.md$/)
  assert.equal(previewFile(url), md)
  const dir = url.slice(0, url.lastIndexOf('/') + 1)
  assert.equal(previewFile(`${dir}img/x.png?thumb=1`), image)
  assert.equal(previewFile(`${dir}segredo.txt`), null)
  assert.equal(previewFile(`${dir}..%2Ffora.png`), null)
  assert.equal(previewFile(`${dir}${encodeURIComponent(join(base, 'fora.png'))}`), null)
  assert.equal(previewFile('brandy-art://f/00000000-0000-0000-0000-000000000000/a.md'), null)
  assert.equal(previewFile('brandy-art://p/x/a.md'), null)
  // the same file keeps its address
  assert.equal(openPreview(md)!.url, url)
})

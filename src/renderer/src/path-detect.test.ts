import test from 'node:test'
import assert from 'node:assert/strict'
import { extractPaths, isWebLink, pathCandidate, splitPlainPaths } from './path-detect.ts'

test('accepts absolute, home, windows and relative paths', () => {
  const ok = [
    '/Users/ana/Canais/br/out/video-longo-br.mp4', '~/notas/a.md', './a/b', '../x.txt',
    'publicar/PUBLICAR.md', 'capas/A.jpg', 'PUBLICAR.md', 'C:\\Users\\ana\\a.mp4', 'D:/x/y.png',
    'src\\main\\index.ts', '/Users/ana/Meus Vídeos/a b.mp4', 'publicar/'
  ]
  for (const p of ok) assert.equal(pathCandidate(p)?.length ? true : false, true, p)
  assert.equal(pathCandidate(' capas/A.jpg '), 'capas/A.jpg')
})

test('drops the line suffix', () => {
  assert.equal(pathCandidate('src/a.ts:12'), 'src/a.ts')
  assert.equal(pathCandidate('src/a.ts:12:5'), 'src/a.ts')
  assert.equal(pathCandidate('src/a.ts#L10-L20'), 'src/a.ts')
})

test('rejects what is not a path', () => {
  const no = [
    '', 'npm', 'https://a.com/x.png', 'file:///etc/passwd', 'mailto:a@b.com', '--flag', '-p',
    'src/**/*.ts', 'a?.md', '<id>/a.md', '${W}/a.ts', 'a | b', '/', '/graphify', '1.2.3', 'a\nb/c.md',
    '.../out/video.mp4', 'br/videos/…/out/v.mp4', '//server/share/a.txt', '\\\\server\\share\\a.txt',
    'const a = "x/y.ts";', 'x'.repeat(1100) + '/a.md'
  ]
  for (const p of no) assert.equal(pathCandidate(p), null, p)
})

test('splits plain text around file paths only', () => {
  assert.deepEqual(splitPlainPaths('veja (capas/A.jpg), ou /tmp/x/b.md.'), [
    'veja (', { raw: 'capas/A.jpg', path: 'capas/A.jpg' }, '), ou ', { raw: '/tmp/x/b.md', path: '/tmp/x/b.md' }, '.'
  ])
  assert.equal(splitPlainPaths('e/ou, 24/7, input/output e PUBLICAR.md'), null)
  assert.equal(splitPlainPaths('abra http://a.com/x/y.html agora'), null)
})

test('lists a message’s paths in order of citation, without fenced blocks', () => {
  const md = [
    'Vídeo: `/p/br/out/v.mp4`', '', '```sh', 'cat `no/a.md`', '```',
    'Use `publicar/PUBLICAR.md`, [capa](capas/Minha%20Capa.jpg), docs/x.txt e `publicar/PUBLICAR.md`.',
    '[site](https://a.com/b.md)'
  ].join('\n')
  assert.deepEqual(extractPaths(md), ['/p/br/out/v.mp4', 'publicar/PUBLICAR.md', 'capas/Minha Capa.jpg', 'docs/x.txt'])
})

test('recognises only whole http(s) URLs', () => {
  assert.equal(isWebLink('https://a.com/x?y=1'), true)
  assert.equal(isWebLink('http://localhost:3000'), true)
  for (const s of ['curl https://a.com', 'ftp://a.com', 'https://', 'javascript:alert(1)', 'a.com']) assert.equal(isWebLink(s), false, s)
})

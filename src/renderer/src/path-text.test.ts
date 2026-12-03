import test from 'node:test'
import assert from 'node:assert/strict'
import { pathPieces } from './path-detect.ts'

test('plain text is cut into prose, backtick spans and paths', () => {
  assert.deepEqual(pathPieces('Salvei `out/a b.png` e docs/x.md, ok.'), [
    'Salvei ', { raw: 'out/a b.png', path: 'out/a b.png', code: true, source: '`out/a b.png`' }, ' e ', { raw: 'docs/x.md', path: 'docs/x.md' }, ', ok.'
  ])
  assert.deepEqual(pathPieces('file:///C:/a/b.mp4'), [{ raw: 'file:///C:/a/b.mp4', path: 'C:/a/b.mp4' }])
})

test('text without paths stays whole, backticks included', () => {
  for (const s of ['versão 1.2.3 e http://a.com/x/y.png', 'rode `npm test`', 'e/ou 24/7', ''])
    assert.deepEqual(pathPieces(s), s ? [s] : [], s)
})

test('a markdown link in plain text names its target, never the whole syntax', () => {
  assert.deepEqual(pathPieces('a [capa](capas/A.jpg) b'), ['a ', { raw: 'capa', path: 'capas/A.jpg', source: '[capa](capas/A.jpg)' }, ' b'])
  assert.deepEqual(pathPieces('[site](https://a.com/b.md)'), ['[site](https://a.com/b.md)'])
})

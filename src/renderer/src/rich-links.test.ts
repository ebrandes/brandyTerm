import test from 'node:test'
import assert from 'node:assert/strict'
import remarkPathLinks from './rich-links.ts'

const text = (value: string) => ({ type: 'text', value })
const run = (...children: any[]) => {
  const tree = { type: 'root', children: [{ type: 'paragraph', children }] }
  remarkPathLinks()(tree)
  return tree.children[0].children as any[]
}

test('a path written in prose becomes a link node carrying the path', () => {
  const out = run(text('veja publicar/PUBLICAR.md hoje'))
  assert.deepEqual(out.map((n) => n.type), ['text', 'link', 'text'])
  assert.equal(out[1].url, '')
  assert.equal(out[1].data.hProperties['data-path'], 'publicar/PUBLICAR.md')
  assert.deepEqual(out[1].children, [text('publicar/PUBLICAR.md')])
})

test('nested text is covered; links and code are left alone', () => {
  const out = run(
    { type: 'strong', children: [text('capas/A.jpg')] },
    { type: 'link', url: 'x', children: [text('capas/B.jpg')] },
    { type: 'inlineCode', value: 'capas/C.jpg' }
  )
  assert.equal(out[0].children[0].type, 'link')
  assert.deepEqual(out[1].children, [text('capas/B.jpg')])
  assert.equal(out[2].type, 'inlineCode')
})

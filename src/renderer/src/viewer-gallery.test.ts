import test from 'node:test'
import assert from 'node:assert/strict'
import { galleryLabel, galleryStep, makeGallery } from './viewer-gallery.ts'

const f = (disk: string) => ({ disk })
const list = [f('/a.md'), f('/b.md'), f('/c.md')]

test('a block with several files gives a gallery at the clicked one, repeats counted once', () => {
  const g = makeGallery(f('/b.md'), [...list, f('/a.md')])!
  assert.deepEqual([g.items.length, g.index, galleryLabel(g)], [3, 1, '2 de 3'])
})

test('one file, no block, or a clicked file outside it: no gallery', () => {
  assert.equal(makeGallery(f('/a.md')), null)
  assert.equal(makeGallery(f('/a.md'), [f('/a.md'), f('/a.md')]), null)
  assert.equal(makeGallery(f('/z.md'), list), null)
})

test('the first file has no previous and the last no next: the ends do not wrap', () => {
  const first = makeGallery(list[0], list)!
  assert.equal(galleryStep(first, -1), null)
  assert.equal(galleryLabel(galleryStep(first, 1)!), '2 de 3')
  const last = makeGallery(list[2], list)!
  assert.equal(galleryStep(last, 1), null)
  assert.deepEqual(galleryStep(last, -1)!.items[galleryStep(last, -1)!.index], f('/b.md'))
})

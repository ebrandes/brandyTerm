import test from 'node:test'
import assert from 'node:assert/strict'
import { createImageCache } from './project-image-cache.ts'

const tick = () => new Promise((r) => setTimeout(r, 0))

test('pergunta ao main uma vez por projeto e aparência', async () => {
  const asked: string[] = []
  const cache = createImageCache(async (id) => (asked.push(id), `data:${id}`))
  let changes = 0
  cache.subscribe(() => changes++)
  cache.ensure('p1', 'a')
  cache.ensure('p1', 'a')
  assert.equal(cache.peek('p1', 'a'), null)
  await tick()
  assert.equal(cache.peek('p1', 'a'), 'data:p1')
  cache.ensure('p1', 'a')
  assert.deepEqual(asked, ['p1'])
  assert.equal(changes, 1)
  // another look asks again; the old key no longer reads
  cache.ensure('p1', 'b')
  assert.equal(cache.peek('p1', 'a'), null)
  await tick()
  assert.deepEqual(asked, ['p1', 'p1'])
  cache.refresh('p1')
  await tick()
  assert.equal(asked.length, 3)
})

test('resposta velha não sobrescreve a nova; erro vira null', async () => {
  const pending: ((v: string | null) => void)[] = []
  const cache = createImageCache(() => new Promise((r) => pending.push(r)))
  cache.ensure('p1', 'a')
  cache.ensure('p1', 'b')
  pending[1]!('nova')
  pending[0]!('velha')
  await tick()
  assert.equal(cache.peek('p1', 'b'), 'nova')
  const failing = createImageCache(() => Promise.reject(new Error('x')))
  failing.ensure('p2', 'k')
  await tick()
  assert.equal(failing.peek('p2', 'k'), null)
})

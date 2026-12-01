import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLifeProbe } from './life-probe.ts'
import { wroteSince } from './life-files.ts'

const table = (cpu: Record<number, string>) => `10 1 ${cpu[10]}\n11 10 ${cpu[11]}\n99 1 55:00.00\n`

test('one process listing serves every thread, and each reads only its own tree', async () => {
  let lists = 0
  let child = 0
  const walked: string[] = []
  const probe = createLifeProbe('darwin', async () => (lists++, table({ 10: '0:01.00', 11: `0:0${++child * 2}.00` })), (root) => (walked.push(root), false))
  const targets = [
    { key: 'a', pid: 10, root: '/a', now: 0 },
    { key: 'b', pid: 12345, root: '/b', now: 0 }
  ]
  await probe(targets)
  const lives = await probe(targets.map((x) => ({ ...x, now: 30_000 })))
  assert.equal(lists, 2)
  assert.deepEqual(lives.get('a'), { active: true, work: true })
  assert.equal(lives.get('b'), undefined, 'a pid that is not listed says nothing')
  assert.deepEqual(walked, [], 'files are not walked while a child is busy')
})

test('files are looked at only when the processes are quiet, since the previous sample', async () => {
  const since: number[] = []
  const probe = createLifeProbe('darwin', async () => table({ 10: '0:01.00', 11: '0:01.00' }), (_root, from) => (since.push(from), true))
  await probe([{ key: 'a', pid: 10, root: '/a', now: 1000 }])
  const lives = await probe([{ key: 'a', pid: 10, root: '/a', now: 31_000 }])
  assert.deepEqual(since, [1000])
  assert.deepEqual(lives.get('a'), { active: true, work: true })
})

test('a listing that fails judges nothing', async () => {
  const probe = createLifeProbe('darwin', async () => Promise.reject(new Error('sem ps')), () => true)
  assert.equal((await probe([{ key: 'a', pid: 10, root: '/a', now: 0 }])).size, 0)
})

test('a thread left out of a pass starts over the next time', async () => {
  const probe = createLifeProbe('darwin', async () => table({ 10: '0:01.00', 11: '0:01.00' }), () => false)
  const a = { key: 'a', pid: 10, root: '/a', now: 0 }
  await probe([a])
  await probe([])
  assert.equal((await probe([{ ...a, now: 30_000 }])).get('a'), undefined)
})

test('wroteSince sees a new file, but not old ones, hidden folders, dependencies or future dates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'life-'))
  try {
    const now = Date.now()
    const at = (path: string, ms: number) => {
      mkdirSync(join(dir, path, '..'), { recursive: true })
      writeFileSync(join(dir, path), 'x')
      utimesSync(join(dir, path), ms / 1000, ms / 1000)
    }
    at('old.txt', now - 600_000)
    at('.git/index', now)
    at('node_modules/a/b.js', now)
    at('from-an-archive.bin', now + 3_600_000)
    assert.equal(wroteSince(dir, now - 30_000, now), false)
    at('out/video/part.ts', now - 1000)
    assert.equal(wroteSince(dir, now - 30_000, now), true)
    assert.equal(wroteSince(join(dir, 'nao-existe'), 0, now), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

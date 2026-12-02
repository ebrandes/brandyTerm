import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mediaScanner, scanMedia } from './media-scan.ts'

test('scanMedia lists recent media, oldest first, skipping hidden and heavy folders and long sequences', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'brandy-scan-')))
  for (const dir of ['out', 'frames', 'node_modules', '.cache']) mkdirSync(join(root, dir))
  const since = Date.now() - 5000
  const put = (rel: string, at: number) => {
    writeFileSync(join(root, rel), 'x')
    utimesSync(join(root, rel), new Date(at), new Date(at))
  }
  put('out/b.mp3', since + 3000)
  put('out/a.png', since + 2000)
  put('out/notes.md', since + 2000)
  put('out/old.png', since - 60_000)
  put('node_modules/x.png', since + 2000)
  put('.cache/y.png', since + 2000)
  for (let i = 0; i < 30; i++) put(`frames/${i}.png`, since + i)
  const found = await scanMedia(root, since)
  assert.deepEqual(found.slice(-2), [join(root, 'out', 'a.png'), join(root, 'out', 'b.mp3')])
  assert.equal(found.length, 14)
})

function harness(everyMs = 15_000) {
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 })
  const scans: number[] = []
  const applied: [string[], string | undefined][] = []
  let step: string | undefined = 'um'
  const scanner = mediaScanner({
    root: '/p',
    since: 999_000,
    step: () => step,
    apply: (paths, at) => applied.push([paths, at]),
    everyMs,
    settleMs: 500,
    scan: async (_root, since) => (scans.push(since), ['/p/a.mp3'])
  })
  const wait = async (ms: number) => {
    mock.timers.tick(ms)
    // lets the pending scan's promise finish
    await new Promise((r) => setImmediate(r))
  }
  return { scanner, scans, applied, wait, to: (s: string) => (step = s) }
}
test.afterEach(() => mock.timers.reset())

test('a burst of calls is one scan; the next waits for the interval and still happens by itself', async () => {
  const h = harness()
  h.scanner.poke()
  h.scanner.poke()
  h.scanner.poke()
  assert.equal(h.scans.length, 0, 'never inside the event itself')
  await h.wait(500)
  assert.deepEqual(h.scans, [997_000])
  assert.deepEqual(h.applied, [[['/p/a.mp3'], 'um']])
  h.to('dois')
  h.scanner.poke()
  h.to('três')
  await h.wait(14_000)
  assert.equal(h.scans.length, 1)
  await h.wait(1000)
  // the second look starts where the first did, with the step of when it was asked
  assert.deepEqual(h.scans, [997_000, 998_500])
  assert.equal(h.applied[1][1], 'dois')
  await h.wait(60_000)
  assert.equal(h.scans.length, 2, 'no scan without a request')
})

test('a stopped scanner does nothing more', async () => {
  const h = harness()
  h.scanner.poke()
  h.scanner.stop()
  h.scanner.poke()
  await h.wait(60_000)
  assert.equal(h.scans.length, 0)
})

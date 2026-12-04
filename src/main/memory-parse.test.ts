import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMemoryLevel, parseMeminfo, parsePsRss, parseWinRss, treeRssMB } from './memory-parse.ts'

test('memory level: a percentage, or null for anything else', () => {
  assert.equal(parseMemoryLevel('42\n'), 42)
  assert.equal(parseMemoryLevel('x'), null)
  assert.equal(parseMemoryLevel(''), null)
})

test('meminfo: kB become MB of 1024 * 1024 bytes', () => {
  const out = 'MemTotal:       16384000 kB\nMemFree:         1000000 kB\nMemAvailable:    8192000 kB\nBuffers: 5 kB\n'
  assert.deepEqual(parseMeminfo(out), { totalMB: 16000, availableMB: 8000 })
  assert.equal(parseMeminfo('MemTotal: 1 kB\n'), null)
  assert.equal(parseMeminfo(''), null)
})

test('ps rss: skips malformed lines', () => {
  const out = '    1     0  1024\n  200     1 20480\nlixo here\n'
  assert.deepEqual(parsePsRss(out), [
    { pid: 1, ppid: 0, rssKB: 1024 },
    { pid: 200, ppid: 1, rssKB: 20480 }
  ])
})

test('windows rss: a single object or an array, bytes to KB', () => {
  const one = JSON.stringify({ ProcessId: 10, ParentProcessId: 4, WorkingSetSize: 2 * 1024 * 1024 })
  assert.deepEqual(parseWinRss(one), [{ pid: 10, ppid: 4, rssKB: 2048 }])
  const many = JSON.stringify([{ ProcessId: 1, ParentProcessId: 0, WorkingSetSize: 1024 }, { ProcessId: 2, ParentProcessId: 1, WorkingSetSize: null }])
  assert.deepEqual(parseWinRss(many), [
    { pid: 1, ppid: 0, rssKB: 1 },
    { pid: 2, ppid: 1, rssKB: 0 }
  ])
})

test('tree rss: the process and its descendants, not strangers', () => {
  const mb = (n: number) => n * 1024
  const procs = [
    { pid: 100, ppid: 1, rssKB: mb(100) },
    { pid: 101, ppid: 100, rssKB: mb(50) },
    { pid: 102, ppid: 101, rssKB: mb(25) },
    { pid: 900, ppid: 1, rssKB: mb(999) }
  ]
  assert.equal(treeRssMB(procs, 100), 175)
  assert.equal(treeRssMB(procs, 12345), 0)
})

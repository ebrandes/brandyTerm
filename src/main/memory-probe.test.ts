import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryProbe } from './memory-probe.ts'

const MB = 1024 * 1024
const os = { totalmem: () => 16000 * MB, freemem: () => 1 }
const never = async () => assert.fail('no file read expected')

test('darwin: available is the memorystatus level times total, never freemem', async () => {
  const calls: string[] = []
  const run = async (file: string, args: string[]) => {
    calls.push([file, ...args].join(' '))
    return file === 'sysctl' ? '25\n' : '  1  0  2048\n'
  }
  const probe = createMemoryProbe(run, 'darwin', { os, readFile: never })
  assert.deepEqual(await probe(), { totalMB: 16000, availableMB: 4000, procs: [{ pid: 1, ppid: 0, rssKB: 2048 }] })
  assert.deepEqual(calls, ['sysctl -n kern.memorystatus_level', 'ps -axo pid=,ppid=,rss='])
})

test('darwin: an unreadable level throws', async () => {
  const run = async (file: string) => (file === 'sysctl' ? 'nope' : '')
  await assert.rejects(createMemoryProbe(run, 'darwin', { os, readFile: never })())
})

test('linux: reads /proc/meminfo', async () => {
  const run = async () => '  7  1  100\n'
  const readFile = async (path: string) => {
    assert.equal(path, '/proc/meminfo')
    return 'MemTotal: 16384000 kB\nMemAvailable: 8192000 kB\n'
  }
  const reading = await createMemoryProbe(run, 'linux', { os, readFile })()
  assert.deepEqual([reading.totalMB, reading.availableMB, reading.procs.length], [16000, 8000, 1])
})

test('linux: a meminfo that cannot be parsed throws', async () => {
  await assert.rejects(createMemoryProbe(async () => '', 'linux', { os, readFile: async () => 'x' })())
})

test('win32: freemem over totalmem, PowerShell process list', async () => {
  let asked = ''
  const run = async (file: string, args: string[]) => {
    asked = file + ' ' + args.join(' ')
    return JSON.stringify({ ProcessId: 3, ParentProcessId: 1, WorkingSetSize: 4096 })
  }
  const reading = await createMemoryProbe(run, 'win32', { os: { totalmem: () => 8000 * MB, freemem: () => 2000 * MB }, readFile: never })()
  assert.deepEqual(reading, { totalMB: 8000, availableMB: 2000, procs: [{ pid: 3, ppid: 1, rssKB: 4 }] })
  assert.match(asked, /^powershell .*WorkingSetSize/)
})

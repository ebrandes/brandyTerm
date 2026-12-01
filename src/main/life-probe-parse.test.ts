import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePsCpu, parseWinCpu } from './life-probe-parse.ts'

const brief = (list: { pid: number; ppid: number; cpuMs: number }[]) => list.map((p) => [p.pid, p.ppid, p.cpuMs])

test('ps cpu time: macOS minutes with hundredths, Linux hours, and days', () => {
  const out = '    1     0  12:34.56\n  200     1 1234:00.05\n  300   200 01:02:03\n  400   200 2-00:00:01\nlixo\n'
  assert.deepEqual(brief(parsePsCpu(out)), [
    [1, 0, 754_560],
    [200, 1, 74_040_050],
    [300, 200, 3_723_000],
    [400, 200, 172_801_000]
  ])
})

test('Windows adds kernel and user time, in units of 100 ns', () => {
  const row = { ProcessId: 8, ParentProcessId: 4, KernelModeTime: 10_000_000, UserModeTime: 5_000_000, Started: 1_700_000_000_000 }
  assert.deepEqual(parseWinCpu(JSON.stringify([row])), [{ pid: 8, ppid: 4, cpuMs: 1500, startedAt: 1_700_000_000_000 }])
  // PowerShell writes a list of one as the object itself
  assert.deepEqual(brief(parseWinCpu(JSON.stringify({ ...row, Started: null }))), [[8, 4, 1500]])
  assert.throws(() => parseWinCpu('nada'))
})

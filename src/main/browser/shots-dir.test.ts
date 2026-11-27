import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { removeShots, shotsDir, sweepShots } from './shots-dir.ts'

test('the start removes the screenshots of runs that are gone, and only those', () => {
  const data = fs.mkdtempSync(join(os.tmpdir(), 'bsweep-'))
  for (const pid of [10, 20, 30]) fs.mkdirSync(shotsDir(data, pid))
  fs.writeFileSync(join(shotsDir(data, 10), 'a.jpg'), 'x')
  fs.mkdirSync(join(data, 'browser-shots-mine'))
  sweepShots(data, 30, (pid) => pid === 20)
  assert.deepEqual(fs.readdirSync(data).sort(), ['browser-shots-20', 'browser-shots-30', 'browser-shots-mine'])
  removeShots(shotsDir(data, 30))
  assert.equal(fs.existsSync(shotsDir(data, 30)), false)
})

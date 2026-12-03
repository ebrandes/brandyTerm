import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { probeAgy } from './adapters/antigravity-probe.ts'
import { resolveCli } from './adapters/proc.ts'
import { refreshProcessPath } from './agent-path.ts'

test('a CLI in a folder the process did not have is found after the refresh, without a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-path-'))
  try {
    writeFileSync(join(dir, 'agy'), '', { mode: 0o755 })
    const env: NodeJS.ProcessEnv = { PATH: '/nowhere' }
    const detect = () => probeAgy(async (_c, args) => (args[0] === '--version' ? '1.5.23' : '{"status":"SUCCESS","num_turns":0}'), resolveCli('agy', { path: env.PATH, platform: 'darwin' }))
    assert.equal((await detect()).found, false)
    assert.equal(await refreshProcessPath({ platform: 'darwin', env, login: async () => ['/nowhere', dir].join(delimiter) }), true)
    const after = await detect()
    assert.deepEqual([after.found, after.loggedIn, after.version], [true, true, '1.5.23'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Mac: what was there keeps its order; nothing new changes nothing', async () => {
  const env: NodeJS.ProcessEnv = { PATH: '/b:/a' }
  const login = async () => '/a:/b:/c:/c'
  assert.equal(await refreshProcessPath({ platform: 'darwin', env, login }), true)
  assert.equal(env.PATH, '/b:/a:/c')
  assert.equal(await refreshProcessPath({ platform: 'darwin', env, login }), false)
  assert.equal(env.PATH, '/b:/a:/c')
})

test('Windows: the folders of the official installers, only those that exist and are not there yet', async () => {
  const env: NodeJS.ProcessEnv = { Path: 'C:\\Windows;C:\\Users\\eu\\AppData\\Roaming\\NPM', USERPROFILE: 'C:\\Users\\eu', APPDATA: 'C:\\Users\\eu\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\eu\\AppData\\Local' }
  const asked: string[] = []
  const exists = (d: string) => (asked.push(d), !d.includes('.local'))
  const login = async () => assert.fail('Windows has no login shell')
  assert.equal(await refreshProcessPath({ platform: 'win32', env, exists, login }), true)
  assert.equal(asked.length, 3)
  const parts = env.Path!.split(';')
  assert.deepEqual(parts.slice(0, 2), ['C:\\Windows', 'C:\\Users\\eu\\AppData\\Roaming\\NPM'])
  assert.match(parts.at(-1)!, /agy.bin$/)
  assert.equal(env.PATH, undefined)
})

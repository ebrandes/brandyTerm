import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { claudeSpawner } from './claude-spawn.ts'

const node = (script: string, signal = new AbortController().signal) => ({ command: process.execPath, args: ['-e', script], cwd: process.cwd(), env: { ...process.env }, signal })

test('the spawner passes stderr on, pipes stdin/stdout and tells the pid only while the process lives', async () => {
  let stderr = ''
  const s = claudeSpawner((d) => (stderr += d))
  assert.equal(s.pid(), undefined)
  const child = s.spawn(node('process.stderr.write("falhou"); process.stdin.pipe(process.stdout)'))
  assert.ok(s.pid()! > 0)
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  const closed = once(child as never, 'exit')
  child.stdin.end('eco')
  await closed
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(out, 'eco')
  assert.equal(stderr, 'falhou')
  assert.equal(s.pid(), undefined)
})

test('aborting still kills the process', async () => {
  const abort = new AbortController()
  const child = claudeSpawner(() => {}).spawn(node('setInterval(() => {}, 1000)', abort.signal))
  child.on('error', () => {})
  // not events.once: aborting emits 'error' too, and once() would reject on it
  const closed = new Promise((r) => child.once('exit', r))
  abort.abort()
  await closed
  assert.equal(child.killed, true)
})

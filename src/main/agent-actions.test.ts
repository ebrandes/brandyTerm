import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createActionRunner, spawnAction, type Exec } from './agent-actions.ts'
import type { ActionStatus } from '../shared/agent-actions.ts'

/** never runs a real install: the process is faked */
function fake(over: Partial<Parameters<typeof createActionRunner>[0]> = {}) {
  const calls: { cmd: string; args: string[] }[] = []
  const seen: ActionStatus[] = []
  const order: string[] = []
  let line: (l: string) => void = () => {}
  let end: (code: number | null) => void = () => {}
  let killed = 0
  const exec: Exec = (cli, args, onLine) => {
    calls.push({ cmd: cli.cmd, args })
    line = onLine
    const done = new Promise<number | null>((r) => (end = r))
    return { done, cancel: () => { killed++; end(null) } }
  }
  const runner = createActionRunner({
    exec,
    resolve: (name) => ({ cmd: '/bin/' + name, prefix: [] }),
    path: async () => '/login/bin',
    platform: 'darwin',
    onStatus: (s) => { seen.push(s); order.push(s.state) },
    after: async () => { order.push('detect') },
    ...over
  })
  const settle = () => new Promise((r) => setImmediate(r))
  return { runner, calls, seen, order, settle, out: (l: string) => line(l), exit: (c: number | null) => end(c), kills: () => killed }
}

test('runs the table command, reports progress and detects before saying it is done', async () => {
  const f = fake()
  assert.deepEqual(await f.runner.run('codex', 'update'), { ok: true })
  assert.deepEqual(f.calls, [{ cmd: '/bin/codex', args: ['update'] }])
  f.out('\u001b[32mbaixando\u001b[0m')
  assert.deepEqual(f.seen.at(-1), { agent: 'codex', kind: 'update', state: 'running', lines: ['baixando'] })
  f.exit(0)
  await f.settle()
  assert.deepEqual(f.order.slice(-2), ['detect', 'done'])
})

test('keeps only the last lines', async () => {
  const f = fake()
  await f.runner.run('codex', 'update')
  for (let i = 0; i < 100; i++) f.out('l' + i)
  assert.equal(f.seen.at(-1)!.lines.length, 40)
  assert.equal(f.seen.at(-1)!.lines.at(-1), 'l99')
})

test('refuses what is not a runnable table entry, without starting anything', async () => {
  const f = fake()
  assert.equal((await f.runner.run('antigravity', 'configure')).ok, false)
  assert.equal((await f.runner.run('claude; rm -rf ~', 'install')).ok, false)
  assert.equal((await f.runner.run('claude', 'x' as never)).ok, false)
  assert.equal((await f.runner.run(undefined as never, 'install')).ok, false)
  assert.equal(f.calls.length, 0)
})

test('one action at a time, also while the agents are being detected', async () => {
  let release = () => {}
  const f = fake({ after: () => new Promise<void>((r) => (release = r)) })
  await f.runner.run('codex', 'update')
  assert.match((await f.runner.run('claude', 'update')).error!, /em andamento/)
  f.exit(0)
  await f.settle()
  assert.equal((await f.runner.run('claude', 'update')).ok, false)
  release()
  await f.settle()
  assert.equal((await f.runner.run('claude', 'update')).ok, true)
  assert.equal(f.calls.length, 2)
})

test('missing program says so and starts nothing', async () => {
  const f = fake({ resolve: () => null })
  assert.match((await f.runner.run('codex', 'install')).error!, /npm não encontrado/)
  assert.equal(f.calls.length, 0)
})

test('a non-zero exit is an error and the next action may run', async () => {
  const f = fake()
  await f.runner.run('claude', 'update')
  f.out('EACCES')
  f.exit(1)
  await f.settle()
  assert.equal(f.seen.at(-1)!.state, 'error')
  assert.match(f.seen.at(-1)!.error!, /código 1/)
  assert.deepEqual(f.seen.at(-1)!.lines, ['EACCES'])
  assert.equal((await f.runner.run('claude', 'update')).ok, true)
})

test('cancel kills the process and reports it', async () => {
  const f = fake()
  await f.runner.run('claude', 'update')
  f.runner.cancel()
  await f.settle()
  assert.equal(f.kills(), 1)
  assert.equal(f.seen.at(-1)!.error, 'cancelado')
})

test('a command that never ends is stopped', async () => {
  const f = fake({ timeoutMs: 5 })
  await f.runner.run('claude', 'update')
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(f.kills(), 1)
  assert.match(f.seen.at(-1)!.error!, /demorou/)
})

test('a failing detection does not leave the runner stuck', async () => {
  const f = fake({ after: async () => { throw new Error('x') } })
  await f.runner.run('claude', 'update')
  f.exit(0)
  await f.settle()
  assert.equal(f.seen.at(-1)!.state, 'done')
  assert.equal((await f.runner.run('claude', 'update')).ok, true)
})

const posix = { skip: process.platform === 'win32' }
const sh = { cmd: '/bin/sh', prefix: [] }

test('the real process reports stdout and stderr lines and the exit code', posix, async () => {
  const lines: string[] = []
  const code = await spawnAction(sh, ['-c', 'echo um; printf "dois\\rtres" >&2; exit 3'], (l) => lines.push(l)).done
  assert.equal(code, 3)
  assert.deepEqual(lines.sort(), ['dois', 'tres', 'um'])
})

test('cancel also stops what the command started', posix, async () => {
  const lines: string[] = []
  const run = spawnAction(sh, ['-c', 'sleep 20 & echo $!; wait'], (l) => lines.push(l))
  while (!lines.length) await new Promise((r) => setTimeout(r, 10))
  run.cancel()
  await run.done
  await new Promise((r) => setTimeout(r, 100))
  assert.throws(() => process.kill(Number(lines[0]), 0))
})

test('cancel ends even a command that ignores SIGTERM', posix, async () => {
  const lines: string[] = []
  const run = spawnAction(sh, ['-c', 'trap "" TERM; echo pronto; sleep 20'], (l) => lines.push(l), { graceMs: 100 })
  while (!lines.length) await new Promise((r) => setTimeout(r, 10))
  const t0 = Date.now()
  run.cancel()
  await run.done
  assert.ok(Date.now() - t0 < 3000)
})

test('the child gets the PATH it was resolved with', posix, async () => {
  const lines: string[] = []
  await spawnAction(sh, ['-c', 'echo "$PATH"'], (l) => lines.push(l), { path: '/um:/bin' }).done
  assert.deepEqual(lines, ['/um:/bin'])
})

test('looks for the program in the login shell PATH', async () => {
  const asked: (string | undefined)[] = []
  const f = fake({ resolve: (name, path) => { asked.push(path); return { cmd: name, prefix: [] } } })
  await f.runner.run('codex', 'update')
  assert.deepEqual(asked, ['/login/bin'])
})

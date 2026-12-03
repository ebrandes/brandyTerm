import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAntigravityAdapter } from './antigravity.ts'
import { fileListText } from './antigravity-files.ts'
import { agentStatus } from '../../renderer/src/side-summary.ts'
import type { AgentEvent, RunOpts } from './types.ts'

const cli = { cmd: '/fake/agy', prefix: [] }
const ANSWER = JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'feito' } })

function setup() {
  const home = mkdtempSync(join(tmpdir(), 'agy-run-'))
  const proj = join(home, 'proj')
  mkdirSync(proj)
  mkdirSync(join(home, 'notas', 'Vivo'), { recursive: true })
  const spawned: { args: string[]; cwd: string; env: NodeJS.ProcessEnv; input: string; entries: string[] }[] = []
  const fakes: Parameters<typeof createAntigravityAdapter>[0] = {
    cli: () => cli,
    home: () => home,
    files: async () => ['src/a.ts', 'README.md'],
    spawn: (_cli, args, o) => {
      spawned.push({ args, cwd: o.cwd, env: o.env!, input: o.input!, entries: readdirSync(o.cwd) })
      o.onLine(ANSWER)
      return { done: Promise.resolve({ code: 0, stderr: '', cancelled: false }), cancel() {} }
    }
  }
  const adapter = createAntigravityAdapter(fakes)
  const events: AgentEvent[] = []
  const go = async (opts: Partial<RunOpts> = {}, extra: typeof fakes = {}) => {
    await createAntigravityAdapter({ ...fakes, ...extra }).run({ cwd: proj, prompt: 'oi', tools: 'work', ...opts }, (e) => events.push(e)).done
    const done = events.filter((e) => e.kind === 'done')
    assert.equal(done.length, 1)
    return done[0] as Extract<AgentEvent, { kind: 'done' }>
  }
  return { home, proj, spawned, events, go, adapter }
}

test('a run reads in the project, with the deny rules and the file list', async () => {
  const s = setup()
  const done = await s.go({ appendSystem: 'regra extra' })
  assert.deepEqual([done.ok, done.text], [true, 'feito'])
  const [p] = s.spawned
  assert.equal(p.cwd, s.proj)
  assert.ok(p.args.includes('--sandbox') && p.args.includes('--settings'))
  assert.ok(!p.args.some((a) => /dangerously|add-dir|effort/.test(a)))
  assert.equal(p.env.GEMINI_API_KEY, undefined)
  const content = JSON.parse(p.input).message.content as string
  assert.ok(content.startsWith('regra extra\n\noi'))
  assert.match(content, /Arquivos do projeto:\nsrc\/a\.ts\nREADME\.md$/)
  rmSync(s.home, { recursive: true, force: true })
})

test('a resumed session sends only the new message', async () => {
  const s = setup()
  await s.go({ sessionId: 'abc', appendSystem: 'regra extra' })
  assert.equal(JSON.parse(s.spawned[0].input).message.content, 'oi')
  assert.ok(s.spawned[0].args.includes('abc'))
  rmSync(s.home, { recursive: true, force: true })
})

test("'none' runs in an empty folder, removed afterwards", async () => {
  const s = setup()
  await s.go({ tools: 'none' })
  assert.notEqual(s.spawned[0].cwd, s.proj)
  assert.deepEqual(s.spawned[0].entries, [])
  assert.equal(existsSync(s.spawned[0].cwd), false)
  assert.equal(JSON.parse(s.spawned[0].input).message.content, 'oi')
  rmSync(s.home, { recursive: true, force: true })
})

test('nothing is sent when the folder, a shortcut or an attachment could carry Vivo', async () => {
  const att = { id: '1', name: 'a.txt', kind: 'text' as const, mime: 'text/plain', size: 1, path: '/x/a.txt' }
  const cases: [string, (s: ReturnType<typeof setup>) => Partial<RunOpts>][] = [
    ['ancestor', (s) => ({ cwd: s.home })],
    ['ancestor, no tools', (s) => ({ cwd: s.home, tools: 'none' })],
    ['attachment', () => ({ attachments: [att] })],
    ['shortcut inside', (s) => (symlinkSync(join(s.home, 'notas'), join(s.proj, 'n')), {})]
  ]
  for (const [name, opts] of cases) {
    const s = setup()
    const done = await s.go(opts(s))
    assert.equal(done.ok, false, name)
    assert.match(done.error!, /Vivo/, name)
    assert.equal(s.spawned.length, 0, name)
    rmSync(s.home, { recursive: true, force: true })
  }
})

test("'none' checks the folders above its temporary one", async () => {
  const s = setup()
  const tmp = join(s.home, 'tmp')
  mkdirSync(join(tmp, '.agents'), { recursive: true })
  writeFileSync(join(tmp, '.agents', 'hooks.json'), '{}')
  const done = await s.go({ tools: 'none' }, { tmp: () => tmp })
  assert.match(done.error!, /executa comandos/)
  assert.equal(s.spawned.length, 0)
  assert.deepEqual(readdirSync(tmp), ['.agents'])
  rmSync(s.home, { recursive: true, force: true })
})

test('a refusal arrives only after run() has returned its handle', async () => {
  const s = setup()
  let returned = false
  const seen: boolean[] = []
  const handle = s.adapter.run({ cwd: s.home, prompt: 'oi', tools: 'work' }, () => seen.push(returned))
  returned = true
  await handle.done
  assert.deepEqual(seen, [true])
  rmSync(s.home, { recursive: true, force: true })
})

test('a project that makes agy run commands is refused', async () => {
  const s = setup()
  mkdirSync(join(s.proj, '.agents'))
  writeFileSync(join(s.proj, '.agents', 'hooks.json'), '{}')
  const done = await s.go()
  assert.equal(done.ok, false)
  assert.match(done.error!, /executa comandos/)
  assert.equal(s.spawned.length, 0)
  rmSync(s.home, { recursive: true, force: true })
})

test('a listener that throws on done does not get a second one', async () => {
  const s = setup()
  let dones = 0
  await s.adapter.run({ cwd: s.proj, prompt: 'oi', tools: 'work' }, (e) => {
    if (e.kind === 'done' && ++dones) throw new Error('x')
  }).done
  assert.equal(dones, 1)
  rmSync(s.home, { recursive: true, force: true })
})

test('a failure before agy starts still ends with done', async () => {
  const adapter = createAntigravityAdapter({ cli: () => { throw new Error('shim ilegível') } })
  const events: AgentEvent[] = []
  await adapter.run({ cwd: tmpdir() + '/nada', prompt: 'oi', tools: 'work' }, (e) => events.push(e)).done
  assert.equal(events.length, 1)
  assert.match((events[0] as { error: string }).error, /shim/)
})

test('cancel before agy starts sends nothing', async () => {
  const s = setup()
  const events: AgentEvent[] = []
  const handle = s.adapter.run({ cwd: s.proj, prompt: 'oi', tools: 'work' }, (e) => events.push(e))
  handle.cancel()
  await handle.done
  assert.equal(s.spawned.length, 0)
  assert.deepEqual(events, [{ kind: 'done', ok: false, text: '', error: 'cancelado' }])
  rmSync(s.home, { recursive: true, force: true })
})

for (const [found, loggedIn, installed, status] of [
  [true, true, true, 'pronto'],
  [true, false, false, 'sem login'],
  [false, false, false, 'não instalado']
] as const) {
  test(`detect: found=${found} login=${loggedIn} shows '${status}'`, async () => {
    const info = await createAntigravityAdapter({ probe: async () => ({ found, loggedIn, version: '1.5.18', note: 'n' }) }).detect()
    assert.equal(info.installed, installed)
    assert.equal(agentStatus(info), status)
  })
}

test('detect offers the neon efforts agy lists, and none without a list', async () => {
  const found = { found: true, loggedIn: true, note: 'n' }
  const listed = await createAntigravityAdapter({ probe: async () => ({ ...found, models: ['gemini-4-neon-low'] }) }).detect()
  assert.deepEqual(listed.picks, [{ family: 'neon', id: 'gemini-4-neon', efforts: ['low'] }])
  assert.deepEqual((await createAntigravityAdapter({ probe: async () => found }).detect()).picks, [])
})

test('only Gemini models are offered, the orchestrator first', () => {
  const { models } = createAntigravityAdapter()
  assert.equal(models[0], 'gemini-pro-orchestrator-neon')
  assert.equal(new Set(models).size, 20)
  assert.ok(models.every((m) => m.startsWith('gemini-')))
})

test('the file list is capped and says so', () => {
  assert.equal(fileListText([]), '')
  const many = fileListText(Array.from({ length: 3002 }, (_, i) => `f${i}`))
  assert.match(many, /lista cortada: mais 2 arquivos/)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perCaller, RemoteTerminals } from './terminal-remote.ts'

function fakePty() {
  const log: string[] = []
  let data = (_: string): void => {}
  let exit = (_: { exitCode: number }): void => {}
  return {
    log,
    emit: (d: string) => data(d),
    end: (exitCode: number) => exit({ exitCode }),
    write: (d: string) => { log.push('write ' + d) },
    resize: (c: number, r: number) => { log.push(`resize ${c}x${r}`) },
    kill: () => { log.push('kill') },
    onData: (cb: (d: string) => void) => { data = cb },
    onExit: (cb: (e: { exitCode: number }) => void) => { exit = cb }
  }
}

function setup() {
  const ptys: ReturnType<typeof fakePty>[] = []
  const pushes: [string, string, unknown][] = []
  const denied = new Set<string>()
  const terms = new RemoteTerminals({
    spawn: () => { const p = fakePty(); ptys.push(p); return p },
    push: (id, topic, payload) => { pushes.push([id, topic, payload]); return true },
    allowed: id => !denied.has(id),
    delayMs: 0
  })
  const settle = () => new Promise(r => setTimeout(r, 5))
  return { terms, ptys, pushes, denied, settle }
}

test('each device gets its own shell: output and size never reach anyone else', async () => {
  const s = setup()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.terms.open('laptop', 'a', '/p', 100, 30)
  assert.equal(s.ptys.length, 2)
  s.ptys[0].emit('he')
  s.ptys[0].emit('llo')
  await s.settle()
  assert.deepEqual(s.pushes, [['phone', 'term:data', { id: 'a', data: 'hello' }]])
  s.terms.write('phone', 'a', 'ls')
  s.terms.resize('phone', 'a', 50, 25)
  assert.deepEqual(s.ptys[0].log, ['write ls', 'resize 50x25'])
  assert.deepEqual(s.ptys[1].log, [])
})

test('a device cannot touch a shell it did not open', () => {
  const s = setup()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.terms.write('other', 'a', 'rm')
  s.terms.kill('other', 'a')
  assert.deepEqual(s.ptys[0].log, [])
})

test('opening again keeps the shell and replays what was missed, once', async () => {
  const s = setup()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.ptys[0].emit('one ')
  await s.settle()
  s.ptys[0].emit('two')
  s.pushes.length = 0
  s.terms.open('phone', 'a', '/p', 40, 20)
  await s.settle()
  assert.equal(s.ptys.length, 1)
  assert.deepEqual(s.pushes, [['phone', 'term:data', { id: 'a', data: 'one two' }]])
})

test('losing the permission kills the shell and nothing more is sent', async () => {
  const s = setup()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.denied.add('phone')
  s.ptys[0].emit('secret')
  await s.settle()
  assert.deepEqual(s.pushes, [])
  assert.deepEqual(s.ptys[0].log, ['kill'])
  s.denied.clear()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.denied.add('phone')
  s.terms.prune()
  assert.deepEqual(s.ptys[1].log, ['kill'])
})

test('the exit is told to the owner after the last output', async () => {
  const s = setup()
  s.terms.open('phone', 'a', '/p', 40, 20)
  s.ptys[0].emit('bye')
  s.ptys[0].end(3)
  await s.settle()
  assert.deepEqual(s.pushes.map(p => p[1]), ['term:data', 'term:exit'])
  s.terms.write('phone', 'a', 'x')
  assert.deepEqual(s.ptys[0].log, [])
})

test('a remote call never falls through to the window handler', () => {
  const h = perCaller((a: number) => `window ${a}`, (a: number, id) => `${id} ${a}`)
  assert.equal(h(1, {}), 'window 1')
  assert.equal(h(1, { remote: { deviceId: 'd', terminal: true } }), 'd 1')
})

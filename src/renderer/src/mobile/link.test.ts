import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acceptChannel, type SecureChannel } from '../../../shared/remote/channel.ts'
import { newKeyPair, toB64 } from '../../../shared/remote/crypto.ts'
import { REVOKED_TOPIC, type Socket } from '../../../shared/remote/protocol.ts'
import { loadIdentity } from './identity.ts'
import { HostLink } from './link.ts'
import { sortThreads, stateLabel, threadQuestions } from './thread-view.ts'
import type { Thread } from '../../../shared/types.ts'

const HOST = { id: 'host-1', name: 'Mac do teste', os: 'mac' as const }

function pipe(): [Socket, Socket] {
  const ends = [0, 1].map(() => ({ msg: null as ((d: Uint8Array | string) => void) | null, close: null as (() => void) | null }))
  let open = true
  const make = (me: number): Socket => ({
    send: d => queueMicrotask(() => open && ends[1 - me].msg?.(d)),
    onMessage: cb => void (ends[me].msg = cb),
    onClose: cb => void (ends[me].close = cb),
    close: () => queueMicrotask(() => {
      if (!open) return
      open = false
      for (const e of ends) e.close?.()
    })
  })
  return [make(0), make(1)]
}

const tick = (): Promise<void> => new Promise(r => setTimeout(r, 20))

function rig() {
  const hostKey = newKeyPair()
  const memory = new Map<string, string>()
  const identity = loadIdentity({ getItem: k => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) })
  const channels: SecureChannel[] = []
  const waits: { fn: () => void; ms: number }[] = []
  let reachable = true
  const link = new HostLink({ pub: toB64(hostKey.pub), address: 'x:1', machine: HOST }, identity, {
    dial() {
      if (!reachable) throw new Error('fora da rede')
      const [phone, host] = pipe()
      void acceptChannel(host, hostKey, () => true, HOST).then(ch => {
        ch.serve(async channel => channel + ' ok')
        ch.onPush(() => {})
        channels.push(ch)
        ch.push('state', { projects: [] })
      })
      return phone
    },
    setTimeout: (fn, ms) => waits.push({ fn, ms }),
    clearTimeout: () => {}
  })
  return { link, channels, waits, net: (on: boolean) => { reachable = on } }
}

test('connects, receives the state and other pushes, and comes back after a drop', async () => {
  const r = rig()
  const pushes: string[] = []
  r.link.onPush(topic => pushes.push(topic))
  r.link.start()
  await tick()
  assert.equal(r.link.status, 'online')
  assert.deepEqual(r.link.state, { projects: [] })
  assert.equal(await r.link.request('chat:send'), 'chat:send ok')
  r.channels[0].push('term:data', { id: 'a' })
  await tick()
  assert.deepEqual(pushes, ['term:data'])
  r.channels[0].close()
  await tick()
  assert.equal(r.link.status, 'offline')
  await assert.rejects(r.link.request('chat:send'), /Sem conexão/)
  r.waits.at(-1)!.fn()
  await tick()
  assert.equal(r.link.status, 'online')
  r.link.stop()
})

test('a removed phone says so and stops trying', async () => {
  const r = rig()
  r.link.start()
  await tick()
  r.channels[0].push(REVOKED_TOPIC, null)
  r.channels[0].close()
  await tick()
  assert.equal(r.link.status, 'removed')
  assert.equal(r.link.state, null)
  assert.equal(r.waits.length, 0)
  r.link.retryNow()
  assert.equal(r.link.status, 'removed')
})

test('waits longer after each failure', () => {
  const r = rig()
  r.net(false)
  r.link.start()
  for (let i = 0; i < 7; i++) r.waits.at(-1)!.fn()
  assert.deepEqual(r.waits.map(w => w.ms), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
  assert.equal(r.link.failures, 8)
  r.link.stop()
})

test('threads that need you come first and retired ones are left out', () => {
  const t = (id: string, state: Thread['state'], updatedAt: string, extra: Partial<Thread> = {}) =>
    ({ id, state, updatedAt, ...extra }) as Thread
  const list = sortThreads([
    t('done', 'done', '3'), t('run', 'running', '1'), t('ask', 'waiting', '0'),
    t('gone', 'done', '9', { retired: { reason: 'discarded', at: '' } }),
    t('perm', 'running', '2', { approval: { id: '1', tool: 'Bash', summary: 'x', createdAt: '' } })
  ])
  assert.deepEqual(list.map(x => x.id), ['perm', 'ask', 'run', 'done'])
  assert.equal(stateLabel(list[0]), 'aguardando você')
  const asking = t('q', 'waiting', '1', { question: { text: 'A?', more: [{ text: 'B?' }] } })
  assert.deepEqual(threadQuestions(asking), [{ text: 'A?' }, { text: 'B?' }])
})

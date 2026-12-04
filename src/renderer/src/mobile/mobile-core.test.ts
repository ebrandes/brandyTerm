import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadIdentity, phoneName, type KeyStore } from './identity.ts'
import { loadHosts, removeHost, saveHost } from './hosts-store.ts'
import { webSocket, type WebSocketLike } from './socket.ts'

const memory = (): KeyStore => {
  const m = new Map<string, string>()
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

test('the phone keeps the same key and a v4 id', () => {
  const store = memory()
  const first = loadIdentity(store, 'iPhone')
  assert.match(first.me.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(first.me.os, 'phone')
  assert.deepEqual(loadIdentity(store, 'iPhone'), first)
  assert.equal(phoneName('Mozilla/5.0 (Linux; Android 14)'), 'Android')
})

test('pairing a computer again replaces it; removing forgets it', () => {
  const store = memory()
  const host = (id: string, address: string) => ({ pub: 'p' + id, address, machine: { id, name: id, os: 'mac' as const } })
  saveHost(store, host('a', '10.0.0.1:1'))
  saveHost(store, host('b', '10.0.0.2:1'))
  assert.deepEqual(saveHost(store, host('a', '10.0.0.9:1')).map(h => h.address), ['10.0.0.9:1', '10.0.0.2:1'])
  assert.deepEqual(removeHost(store, 'a').map(h => h.machine.id), ['b'])
  store.setItem('brandy.phone.hosts', 'lixo')
  assert.deepEqual(loadHosts(store), [])
})

test('what is sent while connecting leaves when the socket opens', () => {
  const sent: unknown[] = []
  const ws: WebSocketLike = {
    binaryType: '', readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null,
    send: d => void sent.push(d), close() {}
  }
  let url = ''
  const sock = webSocket('10.0.0.1:47321', u => { url = u; return ws })
  sock.send('olá')
  assert.deepEqual(sent, [])
  ws.readyState = 1
  ws.onopen!()
  assert.deepEqual(sent, ['olá'])
  assert.equal(url, 'ws://10.0.0.1:47321/')
  assert.equal(ws.binaryType, 'arraybuffer')
  const got: unknown[] = []
  ws.onmessage!({ data: new Uint8Array([7]).buffer })
  sock.onMessage(d => got.push(d))
  assert.deepEqual(got, [new Uint8Array([7])])
  ws.readyState = 3
  assert.throws(() => sock.send('x'))
})

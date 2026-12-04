import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { cleanBrowserData, leftovers } from './browser-cleanup.ts'

const names = ['browser-passwords.json', 'browser-shots-12', 'browser-shots-99', 'settings.json', 'Partitions']

test('leftovers lista senhas, capturas e a partição, e ignora o resto', () => {
  const found = leftovers('/u', names)
  assert.ok(found.includes(join('/u', 'browser-passwords.json')))
  assert.ok(found.includes(join('/u', 'browser-shots-12')))
  assert.ok(found.includes(join('/u', 'browser-shots-99')))
  assert.ok(found.includes(join('/u', 'Partitions', 'brandy-browser')))
  assert.ok(!found.includes(join('/u', 'settings.json')))
})

test('leftovers não lista a partição quando não existe pasta Partitions', () => {
  assert.deepEqual(leftovers('/u', ['settings.json']), [])
})

const partition = join('/u', 'Partitions', 'brandy-browser')

test('cleanBrowserData apaga o que sobrou, a partição inclusive, sem carregar a sessão', async () => {
  const removed: string[] = []
  let cleared = 0
  await cleanBrowserData('/u', {
    list: (dir) => (dir === '/u' ? names : ['brandy-browser']),
    remove: (p) => { removed.push(p) },
    clearPartition: async () => { cleared++ },
    log: () => {},
  })
  assert.equal(cleared, 0)
  assert.equal(removed.length, 4)
  assert.ok(removed.includes(partition))
})

test('cleanBrowserData: só limpa pela sessão quando a pasta da partição não sai', async () => {
  const removed: string[] = []
  const logs: string[] = []
  let cleared = 0
  await cleanBrowserData('/u', {
    list: (dir) => (dir === '/u' ? names : ['brandy-browser']),
    remove: (p) => { if (p === partition) throw new Error('EBUSY'); removed.push(p) },
    clearPartition: async () => { cleared++ },
    log: (m) => { logs.push(m) },
  })
  assert.equal(cleared, 1)
  assert.equal(removed.length, 3)
  assert.equal(logs.length, 1)
})

test('cleanBrowserData: remove que lança não rejeita e registra uma vez por falha', async () => {
  const logs: string[] = []
  await cleanBrowserData('/u', {
    list: (dir) => (dir === '/u' ? names : ['brandy-browser']),
    remove: () => { throw new Error('EBUSY') },
    clearPartition: async () => {},
    log: (m) => { logs.push(m) },
  })
  assert.equal(logs.length, 4)
})

test('cleanBrowserData: clearPartition que rejeita não rejeita e registra', async () => {
  const removed: string[] = []
  const logs: string[] = []
  await cleanBrowserData('/u', {
    list: (dir) => (dir === '/u' ? names : ['brandy-browser']),
    remove: (p) => { if (p === partition) throw new Error('EBUSY'); removed.push(p) },
    clearPartition: async () => { throw new Error('boom') },
    log: (m) => { logs.push(m) },
  })
  assert.equal(removed.length, 3)
  assert.equal(logs.length, 2)
})

test('cleanBrowserData com nada para apagar não chama clearPartition nem remove', async () => {
  let calls = 0
  await cleanBrowserData('/u', {
    list: () => [],
    remove: () => { calls++ },
    clearPartition: async () => { calls++ },
    log: () => { calls++ },
  })
  assert.equal(calls, 0)
})

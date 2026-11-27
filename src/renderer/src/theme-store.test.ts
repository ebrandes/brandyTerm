import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createThemeStore, createThemeSync } from './theme-store.ts'

const fakeStorage = (saved?: string) => {
  const values = new Map(saved === undefined ? [] : [['brandy.theme', saved]])
  return {
    values,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
  }
}
const fakeRoot = () => ({ dataset: {} as Record<string, string | undefined> })

test('sem valor salvo, abre no Brandy já na criação', () => {
  const root = fakeRoot()
  const store = createThemeStore({ storage: fakeStorage(), root })
  assert.equal(store.get(), 'brandy')
  assert.equal(root.dataset.theme, 'brandy')
})

test('tema salvo é aplicado na criação', () => {
  const root = fakeRoot()
  const store = createThemeStore({ storage: fakeStorage('papel'), root })
  assert.equal(store.get(), 'papel')
  assert.equal(root.dataset.theme, 'papel')
})

test('valor salvo desconhecido cai no Brandy', () => {
  const root = fakeRoot()
  assert.equal(createThemeStore({ storage: fakeStorage('neon'), root }).get(), 'brandy')
  assert.equal(root.dataset.theme, 'brandy')
})

test('sem storage, ou com storage que lança, ainda abre e troca de tema', () => {
  const fail = (): never => {
    throw new Error('bloqueado')
  }
  for (const storage of [undefined, { getItem: fail, setItem: fail }]) {
    const root = fakeRoot()
    const store = createThemeStore({ storage, root })
    assert.equal(store.get(), 'brandy')
    store.set('claro')
    assert.equal(store.get(), 'claro')
    assert.equal(root.dataset.theme, 'claro')
  }
})

test('set grava, muda o atributo antes de avisar e a inscrição pode ser cancelada', () => {
  const storage = fakeStorage()
  const root = fakeRoot()
  const store = createThemeStore({ storage, root })
  const seen: string[] = []
  const stop = store.subscribe((id) => seen.push(`${id}:${root.dataset.theme}`))
  store.set('grafite')
  assert.equal(storage.values.get('brandy.theme'), 'grafite')
  assert.deepEqual(seen, ['grafite:grafite'])
  stop()
  store.set('papel')
  assert.deepEqual(seen, ['grafite:grafite'])
})

const synced = (local: string) => {
  const store = createThemeStore({ storage: fakeStorage(local), root: fakeRoot() })
  const sent: string[] = []
  return { store, sent, sync: createThemeSync(store, (id) => void sent.push(id)) }
}

test('sem tema no arquivo de configurações, o tema em uso vai para ele', () => {
  const { store, sent, sync } = synced('papel')
  sync(undefined)
  assert.deepEqual(sent, ['papel'])
  assert.equal(store.get(), 'papel')
})

test('o tema do arquivo (edição à mão ou importação) vale na tela, sem voltar para o arquivo', () => {
  const { store, sent, sync } = synced('papel')
  sync('brandy')
  assert.equal(store.get(), 'brandy')
  sync('brandy-flat')
  assert.equal(store.get(), 'brandy-flat')
  assert.deepEqual(sent, [])
})

test('um estado atrasado não desfaz o tema recém-escolhido', () => {
  const { store, sync } = synced('papel')
  sync('papel')
  store.set('brandy')
  sync('papel')
  assert.equal(store.get(), 'brandy')
  sync('brandy')
  assert.equal(store.get(), 'brandy')
})

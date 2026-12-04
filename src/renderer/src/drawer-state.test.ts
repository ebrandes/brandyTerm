import test from 'node:test'
import assert from 'node:assert/strict'
import { DRAWER_KEY, next, readLast, writeLast, type DrawerState } from './drawer-state.ts'

const closed = (last: DrawerState['last'] = 'agentes'): DrawerState => ({ section: null, last })

test('toggle com a gaveta fechada abre na última seção', () => {
  assert.deepEqual(next(closed('conta'), { type: 'toggle' }), { section: 'conta', last: 'conta' })
})

test('toggle com a gaveta aberta fecha e guarda a seção', () => {
  assert.deepEqual(next({ section: 'remoto', last: 'remoto' }, { type: 'toggle' }), { section: null, last: 'remoto' })
})

test("open('fila') abre a fila e grava fila como última", () => {
  assert.deepEqual(next(closed(), { type: 'open', id: 'fila' }), { section: 'fila', last: 'fila' })
})

test('open sem seção abre na última', () => {
  assert.deepEqual(next(closed('plugins'), { type: 'open' }), { section: 'plugins', last: 'plugins' })
})

test('close mantém a última seção', () => {
  assert.deepEqual(next({ section: 'fila', last: 'fila' }, { type: 'close' }), { section: null, last: 'fila' })
})

test('notify abre a gaveta fechada sem tomar o foco (quiet)', () => {
  assert.deepEqual(next(closed('conta'), { type: 'notify', id: 'conectores' }), { section: 'conectores', last: 'conectores', quiet: true })
})

test('notify com a gaveta aberta não troca a seção', () => {
  const open: DrawerState = { section: 'fila', last: 'fila' }
  assert.equal(next(open, { type: 'notify', id: 'conectores' }), open)
})

test('abrir pelo usuário tira o quiet', () => {
  const quiet: DrawerState = { section: 'conectores', last: 'conectores', quiet: true }
  assert.deepEqual(next(quiet, { type: 'open', id: 'conta' }), { section: 'conta', last: 'conta' })
  assert.deepEqual(next(quiet, { type: 'close' }), { section: null, last: 'conectores' })
})

const memory = (init: Record<string, string> = {}) => {
  const data = { ...init }
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) }
}

test('a última seção vem do localStorage, com agentes por padrão', () => {
  assert.equal(readLast(memory({ [DRAWER_KEY]: 'conta' })), 'conta')
  assert.equal(readLast(memory()), 'agentes')
  assert.equal(readLast(memory({ [DRAWER_KEY]: 'navegador' })), 'agentes')
  assert.equal(readLast(undefined), 'agentes')
  const broken = { getItem: () => { throw new Error('off') }, setItem: () => {} }
  assert.equal(readLast(broken), 'agentes')
})

test('writeLast grava na chave da gaveta', () => {
  const store = memory()
  writeLast(store, 'remoto')
  assert.equal(store.data[DRAWER_KEY], 'remoto')
  assert.doesNotThrow(() => writeLast({ getItem: () => null, setItem: () => { throw new Error('cheio') } }, 'fila'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { attention, agentNeedsAction, hasPendingLogin, remoteFailed, accountsBlocked } from './drawer-attention.ts'
import type { AppState } from '../../shared/types.ts'

const state = (extra: Partial<AppState> = {}) => ({ projects: [], agents: [], plugins: [], ...extra }) as AppState
const login = { connectorId: 'x' } as never
const acct = (extra = {}) => ({ id: 'a', label: 'A', kind: 'login', ...extra }) as never
const NOW = 1_000_000

test('estado limpo não avisa nada', () => {
  assert.deepEqual(attention(state(), undefined, NOW), [])
  assert.deepEqual(attention(state({ connectors: { list: [], logins: [] }, accounts: { list: [acct()], activeId: 'a', autoSwitch: true } }), { state: 'off' }, NOW), [])
})

test('login pendente avisa conectores', () => {
  const s = state({ connectors: { list: [], logins: [login] } })
  assert.equal(hasPendingLogin(s.connectors), true)
  assert.equal(hasPendingLogin(undefined), false)
  assert.deepEqual(attention(s, undefined, NOW), ['conectores'])
})

test('acesso remoto ligado e falhando avisa remoto; desligado não', () => {
  const failed = { state: 'failed', port: 1, error: 'x' } as const
  const on = state({ settings: { remote: { enabled: true } } as never })
  assert.equal(remoteFailed(true, failed), true)
  assert.equal(remoteFailed(false, failed), false)
  assert.equal(remoteFailed(true, { state: 'on', port: 1 }), false)
  assert.deepEqual(attention(on, failed, NOW), ['remoto'])
  assert.deepEqual(attention(state(), failed, NOW), [])
  assert.deepEqual(attention(on, undefined, NOW), [])
})

test('conta com erro ou no limite avisa conta', () => {
  const accounts = (a: object) => state({ accounts: { list: [acct(a)], activeId: 'a', autoSwitch: true } })
  assert.deepEqual(attention(accounts({ error: 'token' }), undefined, NOW), ['conta'])
  assert.deepEqual(attention(accounts({ limitedUntil: NOW / 1000 + 60 }), undefined, NOW), ['conta'])
  assert.deepEqual(attention(accounts({ limitedUntil: NOW / 1000 - 60 }), undefined, NOW), [])
  assert.equal(accountsBlocked(undefined, NOW), false)
})

test('segue a ordem das seções', () => {
  const s = state({ connectors: { list: [], logins: [login] }, accounts: { list: [acct({ error: 'e' })], activeId: 'a', autoSwitch: true }, settings: { remote: { enabled: true } } as never })
  assert.deepEqual(attention(s, { state: 'failed', port: 1, error: 'x' }, NOW), ['conectores', 'remoto', 'conta'])
})

test('agentes: CLI achado mas não utilizável, ou instalado sem login, avisam', () => {
  const agent = (a: object) => state({ agents: [{ id: 'claude', name: 'Claude', installed: false, note: '', ...a }] as never })
  assert.deepEqual(attention(agent({ found: true }), undefined, NOW), ['agentes'])
  assert.deepEqual(attention(agent({ installed: true, loggedIn: false }), undefined, NOW), ['agentes'])
  assert.deepEqual(attention(agent({ installed: false }), undefined, NOW), [])
  assert.deepEqual(attention(agent({ installed: true }), undefined, NOW), [])
  assert.equal(agentNeedsAction({ installed: false, found: false, loggedIn: false }), false)
})

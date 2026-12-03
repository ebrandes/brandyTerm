import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentRows, blocked, callError, oldHost, ownerStatus, place, statusKey, type Owner } from './agent-view.ts'
import type { ActionStatus } from '../../../shared/agent-actions.ts'
import type { AgentInfo } from '../../../shared/types.ts'

const agent = (id: AgentInfo['id'], over: Partial<AgentInfo> = {}): AgentInfo => ({ id, name: id, installed: true, note: 'ok', version: '1.0.0', latest: '1.0.0', ...over })
const ids = ['claude', 'codex', 'antigravity'] as const
const owner = (over: Partial<Owner> = {}): Owner => ({ id: 'm1', name: 'PC', os: 'windows', remote: true, online: true, agentAction: { status: null }, ...over })

test('each of the three agents: Instalar when missing, Atualizar when newer, nothing when current', () => {
  const label = (a: AgentInfo) => agentRows([a], 'darwin')[0].action?.label
  for (const id of ids) {
    assert.equal(label(agent(id, { installed: false, found: false, version: undefined })), 'Instalar', id)
    assert.equal(label(agent(id, { latest: '1.1.0' })), 'Atualizar', id)
    assert.equal(label(agent(id)), undefined, id)
  }
})

test('the command is the one of the system of the computer that runs it', () => {
  const gone = [agent('antigravity', { installed: false, found: false })]
  assert.match(agentRows(gone, 'darwin')[0].command!.display, /install\.sh \| bash/)
  assert.match(agentRows(gone, 'darwin', owner())[0].command!.display, /install\.ps1 \| iex/)
  assert.match(agentRows(gone, 'win32', owner({ os: 'mac' }))[0].command!.display, /install\.sh \| bash/)
})

test('the confirmation names the computer', () => {
  assert.equal(place({ id: 'l', name: 'MacBook', os: 'mac' }), 'este computador (MacBook)')
  assert.equal(place(undefined), 'este computador')
  assert.equal(place({ id: 'l', name: 'MacBook', os: 'mac' }, owner()), 'PC')
})

test('offline and old hosts block with a reason; this computer never', () => {
  assert.equal(blocked(undefined), undefined)
  assert.equal(blocked(owner()), undefined)
  assert.equal(blocked(owner({ online: false })), 'PC está desconectado')
  assert.equal(blocked(owner({ agentAction: undefined })), oldHost('PC'))
  assert.equal(callError(new Error("Error invoking remote method 'remote:call': Error: Canal desconhecido: agents:recheck"), owner()), oldHost('PC'))
  assert.equal(callError(new Error('sem resposta'), owner()), 'sem resposta')
})

test("the owner's result shows only to who followed it, until closed", () => {
  const done: ActionStatus = { agent: 'codex', kind: 'update', state: 'done', lines: [], run: 7 }
  const o = owner({ agentAction: { status: done } })
  assert.equal(ownerStatus(o, null, null), null)
  assert.equal(ownerStatus(o, 'm1', null), done)
  assert.equal(ownerStatus(o, 'm1', statusKey(done)), null)
  assert.equal(ownerStatus({ ...o, online: false }, 'm1', null), null)
})

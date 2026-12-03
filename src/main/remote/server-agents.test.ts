// Install and update asked by a paired computer, against a simulated host: no real command runs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withHost, type Env } from './server-rig.ts'
import { registerAgentActions, OTHER_COMMAND } from '../agent-actions-host.ts'
import type { Exec } from '../agent-actions.ts'
import { mergeStates } from '../../renderer/src/remote/merge.ts'
import { agentRows, blocked, callError, oldHost, ownerStatus } from '../../renderer/src/agents/agent-view.ts'
import { newKeyPair, toB64 } from '../../shared/remote/crypto.ts'
import type { AppState } from '../../shared/types.ts'

const local = { projects: [], agents: [], plugins: [] } as unknown as AppState
const missing = { id: 'antigravity', name: 'Antigravity', installed: false, found: false, note: 'não instalado' }

function simulate(e: Env) {
  const ran: string[][] = []
  let installed = false
  let line: (l: string) => void = () => {}
  let end: (code: number) => void = () => {}
  const exec: Exec = (cli, args, onLine) => {
    ran.push([cli.cmd, ...args])
    line = onLine
    return { done: new Promise<number>((r) => (end = r)), cancel: () => end(1) }
  }
  e.state.agents = [{ ...missing }] as AppState['agents']
  const dispose = registerAgentActions(e.reg, {
    platform: 'win32',
    runner: { exec, resolve: (name) => ({ cmd: name, prefix: [] }), path: async () => '' },
    refreshPath: async () => false,
    detect: async () => {
      if (installed) e.state.agents = [{ ...missing, installed: true, found: true, note: 'ok' }] as AppState['agents']
    },
    onStatus: () => {},
    publish: (report) => {
      e.state.agentAction = report
      e.bus.emit('change')
    }
  })
  return { ran, dispose, out: (l: string) => line(l), finish: () => { installed = true; end(0) } }
}

const view = (e: Env, state: AppState) => {
  const merged = mergeStates(local, [{ info: { machine: { ...e.machine, os: 'windows' }, online: true } as never, state }])
  return merged.projects[0].machine!
}

test('a paired computer installs on the host and follows it through the pushed state', () => withHost(async (e) => {
  const sim = simulate(e)
  const ch = await e.connect()
  const pushed: AppState[] = []
  ch.onPush((topic, payload) => { if (topic === 'state') pushed.push(payload as AppState) })
  const until = async (ok: (s: AppState) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const found = pushed.find(ok)
      if (found) return found
      await new Promise((r) => setTimeout(r, 20))
    }
    throw new Error('the state never arrived')
  }
  const owner = view(e, (await ch.request('state:get', undefined)) as AppState)
  assert.deepEqual(owner.agentAction, { status: null })
  assert.equal(blocked(owner), undefined)
  const [row] = agentRows(owner.agents!, 'darwin', owner)
  assert.equal(row.action!.label, 'Instalar')
  assert.equal(row.command!.display, 'irm https://antigravity.google/cli/install.ps1 | iex')

  // what a Mac would run is not what this host runs: refused
  const mac = agentRows(owner.agents!, 'darwin')[0].command!.display
  assert.deepEqual(await ch.request('agents:action-run', { agent: 'antigravity', kind: 'install', expect: mac }), { ok: false, error: OTHER_COMMAND })
  assert.equal(sim.ran.length, 0)

  assert.deepEqual(await ch.request('agents:action-run', { agent: 'antigravity', kind: 'install', expect: row.command!.display }), { ok: true })
  assert.deepEqual(sim.ran, [['powershell', '-NoProfile', '-Command', 'irm https://antigravity.google/cli/install.ps1 | iex']])
  assert.match((await ch.request('agents:action-run', { agent: 'codex', kind: 'install' }) as { error: string }).error, /em andamento/)
  sim.out('baixando')
  const going = view(e, await until((s) => s.agentAction?.status?.lines.includes('baixando') === true))
  assert.equal(ownerStatus(going, null, null)!.state, 'running')
  sim.finish()
  const done = view(e, await until((s) => s.agentAction?.status?.state === 'done'))
  assert.equal(done.agents![0].installed, true)
  assert.equal(ownerStatus(done, done.id, null)!.state, 'done')
  ch.close()
  sim.dispose()
}))

test('a phone installs, cancels and rechecks nothing', () => withHost(async (e) => {
  const sim = simulate(e)
  const key = newKeyPair()
  e.trust.add({ pub: toB64(key.pub), role: 'client', machineId: 'p', name: 'Celular', os: 'phone' })
  const ch = await e.connect(key)
  for (const channel of ['agents:action-run', 'agents:action-cancel', 'agents:recheck'])
    await assert.rejects(ch.request(channel, { agent: 'antigravity', kind: 'install' }), /só no computador/, channel)
  assert.equal(sim.ran.length, 0)
  ch.close()
  sim.dispose()
}))

test('an older host is said to be old, whichever way it fails', () => withHost(async (e) => {
  const ch = await e.connect()
  const state = (await ch.request('state:get', undefined)) as AppState
  delete state.agentAction
  const owner = view(e, state)
  assert.equal(blocked(owner), oldHost('Host'))
  const unknown = await ch.request('agents:recheck', undefined).catch((x) => x)
  assert.equal(callError(unknown, owner), oldHost('Host'))
  e.reg.add('agents:action-cancel', () => {}, 'deny')
  const refused = await ch.request('agents:action-cancel', undefined).catch((x) => x)
  assert.equal(callError(refused, owner), oldHost('Host'))
  ch.close()
}))

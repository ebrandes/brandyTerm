import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { terminalAccess } from './terminal-access.ts'
import { TrustStore } from './trust.ts'
import type { AppState, Project } from '../../shared/types.ts'

test('a shell needs remote access on, the terminal permission and a project the device can see', () => {
  const home = mkdtempSync(join(tmpdir(), 'term-'))
  try {
    const trust = new TrustStore(join(home, 'data'))
    trust.add({ pub: 'k', role: 'client', machineId: 'm', name: 'Celular', os: 'phone' })
    const projects = [{ id: 'a' }, { id: 'h', remoteHidden: true }, { id: 'v', path: home }] as Project[]
    let on = true
    const bus = new EventEmitter()
    const access = terminalAccess({
      enabled: () => on, trust, home, state: () => ({ projects }) as AppState,
      onState: cb => void bus.on('change', cb), push: () => {}
    })
    let changes = 0
    access.onChange(() => changes++)
    assert.equal(access.allowed('k', 'a'), false) // off by default
    trust.setTerminal('k', true)
    assert.equal(changes, 1)
    assert.equal(access.allowed('k', 'a'), true)
    assert.equal(access.allowed('other', 'a'), false)
    assert.equal(access.allowed('k', 'h'), false)
    assert.equal(access.allowed('k', 'v'), false) // contains ~/notas/Vivo
    on = false
    assert.equal(access.allowed('k', 'a'), false)
    on = true
    trust.revoke('k')
    assert.equal(access.allowed('k', 'a'), false)
    bus.emit('change')
    assert.equal(changes, 3)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

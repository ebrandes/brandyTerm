import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { authorize, filterState, HIDDEN } from './host-filter.ts'
import { readGuard } from './read-guard.ts'
import { resolveInside } from '../artifact-read.ts'
import type { AppState, Project } from '../../shared/types.ts'

function withHome(fn: (home: string, state: AppState) => void): void {
  const home = mkdtempSync(join(tmpdir(), 'vivo-'))
  try {
    for (const d of ['notas/Vivo/sub', 'work/app', 'work/linked']) mkdirSync(join(home, d), { recursive: true })
    writeFileSync(join(home, 'notas/Vivo/segredo.md'), 'x')
    symlinkSync(join(home, 'notas/Vivo'), join(home, 'work/linked/atalho'))
    symlinkSync(join(home, 'notas/Vivo/sub'), join(home, 'work/alias'))
    const p = (id: string, path?: string) => ({ id, name: id, path }) as Project
    fn(home, {
      projects: [
        p('app', join(home, 'work/app')), p('home', home), p('notas', join(home, 'notas')),
        p('vivo', join(home, 'notas/Vivo')), p('inside', join(home, 'notas/Vivo/sub')),
        p('alias', join(home, 'work/alias')), p('upper', join(home, 'NOTAS/vivo')),
        p('linked', join(home, 'work/linked')), p('demo')
      ], agents: [], plugins: []
    })
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

test('a project that is, is inside or contains Vivo never leaves the machine', () => withHome((home, state) => {
  assert.deepEqual(filterState(state, home).projects.map(p => p.id), ['app', 'linked', 'demo'])
  for (const id of ['home', 'notas', 'vivo', 'inside', 'alias', 'upper']) {
    assert.deepEqual(authorize('chat:send', { projectId: id }, state, home), { ok: false, error: HIDDEN }, id)
    assert.deepEqual(authorize('term:open', { id }, state, home), { ok: false, error: HIDDEN }, id)
  }
  assert.deepEqual(authorize('archive:list', ['app', 'notas'], state, home), { ok: true, arg: ['app'] })
}))

test('a shortcut to Vivo inside a visible project is neither listed nor read', () => withHome((home, state) => {
  const guard = readGuard({ userData: () => join(home, 'data'), attachmentsRoot: () => join(home, 'data/att'), home: () => home })
  // the handler's own check: a file whose real place is outside the project reads as missing
  assert.equal(resolveInside(join(home, 'work/linked'), 'atalho/segredo.md'), null)
  assert.deepEqual(guard.after('fs:list', { projectId: 'linked' }, [{ path: 'atalho/', kind: 'dir' }], state), [])
  const notas = join(home, 'notas') + '/'
  assert.throws(() => guard.before('fs:browse', notas + 'Vivo/', state))
  assert.deepEqual(guard.after('fs:browse', notas, [{ path: notas + 'Vivo/', kind: 'dir' }], state), [])
}))

test('when Vivo cannot be examined, no folder goes out', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => withHome((home, state) => {
  chmodSync(join(home, 'notas'), 0o000)
  try {
    assert.deepEqual(filterState(state, home).projects.map(p => p.id), ['demo'])
  } finally {
    chmodSync(join(home, 'notas'), 0o755)
  }
}))

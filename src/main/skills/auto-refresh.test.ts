import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { personalCounts, scanInstalled } from '../plugin-scan.ts'
import { installAdded, removeAdded } from '../plugin-add/store.ts'
import { put, tmp } from '../plugin-add/fixtures.ts'
import { createAutoRefresh, skillTargets } from './auto-refresh.ts'
import { projectView } from './view.ts'

/** The app's reload over throwaway folders: what the sidebar would get, and every push of it. */
function make(t: TestContext, dirs = ['plugins', 'skills']) {
  const claudeHome = tmp()
  const userData = tmp()
  for (const d of dirs) mkdirSync(join(claudeHome, d), { recursive: true })
  let state = { rows: [] as string[], personal: 0 }
  const pushed: (typeof state)[] = []
  const auto = createAutoRefresh({
    targets: skillTargets(claudeHome),
    debounceMs: 20,
    reload: () => {
      const installed = scanInstalled(claudeHome, userData).map(({ dir: _d, projectPath: _p, ...f }) => ({ ...f, on: false }))
      const view = projectView({ list: null, itens: [], installed, libSkills: new Set(), fallbackOn: new Set(), platform: 'darwin' })
      state = { rows: view.rows.map((r) => r.id), personal: personalCounts(claudeHome)?.skills ?? 0 }
    },
    snapshot: () => JSON.stringify(state),
    publish: () => void pushed.push(state),
  })
  t.after(() => auto.close())
  auto.now()
  pushed.length = 0
  return { claudeHome, userData, auto, pushed, state: () => state }
}

async function until(ok: () => boolean): Promise<void> {
  for (let i = 0; i < 150 && !ok(); i++) await new Promise((r) => setTimeout(r, 20))
  assert.ok(ok(), 'the list did not update by itself')
}
/** the watcher needs a moment before the first change on macOS */
const settle = () => new Promise((r) => setTimeout(r, 150))

/** What `claude plugin install` leaves on disk. */
function cliInstall(claudeHome: string): void {
  const dir = put(tmp(), { '.claude-plugin/plugin.json': { name: 'ficticio' }, 'skills/uma/SKILL.md': '---\nname: uma\n---\n' })
  put(join(claudeHome, 'plugins'), { 'installed_plugins.json': { plugins: { 'ficticio@loja': [{ scope: 'user', installPath: dir }] } } })
}

test('a plugin installed and removed outside the app shows without a restart', async (t) => {
  const m = make(t)
  await settle()
  cliInstall(m.claudeHome)
  await until(() => m.state().rows.includes('ficticio@loja'))
  put(join(m.claudeHome, 'plugins'), { 'installed_plugins.json': { plugins: {} } })
  await until(() => !m.state().rows.includes('ficticio@loja'))
  assert.equal(m.pushed.length, 2)
})

test('a loose skill created and removed in ~/.claude/skills updates the count', async (t) => {
  const m = make(t)
  await settle()
  put(join(m.claudeHome, 'skills'), { 'nova/SKILL.md': '---\nname: nova\n---\n' })
  await until(() => m.state().personal === 1)
  rmSync(join(m.claudeHome, 'skills', 'nova'), { recursive: true })
  await until(() => m.state().personal === 0)
})

test('nothing is pushed when what the sidebar shows did not change', async (t) => {
  const m = make(t)
  await settle()
  put(join(m.claudeHome, 'plugins'), { 'known_marketplaces.json': {} })
  await settle()
  m.auto.now()
  assert.equal(m.pushed.length, 0)
})

test('a folder that appears later is watched from the next reload on', async (t) => {
  const m = make(t, [])
  mkdirSync(join(m.claudeHome, 'plugins'))
  m.auto.now()
  await settle()
  cliInstall(m.claudeHome)
  await until(() => m.state().rows.includes('ficticio@loja'))
})

test('a watched folder that is deleted and recreated is watched again', async (t) => {
  const m = make(t)
  rmSync(join(m.claudeHome, 'plugins'), { recursive: true })
  mkdirSync(join(m.claudeHome, 'plugins'))
  m.auto.now()
  await settle()
  cliInstall(m.claudeHome)
  await until(() => m.state().rows.includes('ficticio@loja'))
})

test('what the "+" installs and removes is in the very next reload', (t) => {
  const m = make(t)
  const dir = put(tmp(), { 'SKILL.md': '---\nname: pelo-mais\n---\n' })
  const added = installAdded(m.userData, { dir, name: 'pelo-mais', kind: 'skill', origin: dir }, new Set())
  m.auto.now()
  assert.ok(m.state().rows.includes(added.id))
  removeAdded(m.userData, added.id)
  m.auto.now()
  assert.ok(!m.state().rows.includes(added.id))
})

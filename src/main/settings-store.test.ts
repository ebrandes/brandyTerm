import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSettingsStore } from './settings-store.ts'

const AT = '2026-01-02T03:04:05.000Z'
const projects = [{ id: 'p1' }] as Parameters<ReturnType<typeof createSettingsStore>['load']>[0]

function setup(t: { after: (f: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-settings-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const paths = { settingsFile: join(dir, 'settings.json'), localFile: join(dir, 'local-state.json'), themeFile: join(dir, 'window-theme.json') }
  const json = (f: string) => JSON.parse(readFileSync(f, 'utf8'))
  return { paths, json, put: (f: string, v: unknown) => writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)), open: () => createSettingsStore(paths) }
}

const OLD = {
  allowAllThreads: true,
  keepAwake: false,
  notifications: false,
  idleCompact: { enabled: false, minutes: 7, minTokens: 55_000 },
  lastProjectId: 'p1',
  lastSeen: { p1: AT },
  remote: { enabled: true, port: 4545 },
  skillsLibrary: 'eu/kit'
}

test('the old file is split: flat preferences stay, state and machine things move, nothing is lost', (t) => {
  const { paths, json, put, open } = setup(t)
  put(paths.settingsFile, OLD)
  put(paths.themeFile, { theme: 'brandy-flat' })
  const s = open().load(projects)
  assert.deepEqual(s, { ...OLD, theme: 'brandy-flat' })
  assert.deepEqual(json(paths.localFile), { lastProjectId: 'p1', lastSeen: { p1: AT }, remote: { enabled: true, port: 4545 }, skillsLibrary: 'eu/kit' })
  assert.deepEqual(json(paths.settingsFile), {
    version: 1,
    theme: 'brandy-flat',
    allowAllThreads: true,
    keepAwake: false,
    notifications: false,
    idleCompact: false,
    idleCompactMinutes: 7,
    idleCompactMinTokens: 55_000,
    codeMode: true,
    conciseOutput: false,
    threadManager: true,
    memoryReservePct: 15
  })
})

test('migrating twice changes nothing', (t) => {
  const { paths, put, open } = setup(t)
  put(paths.settingsFile, OLD)
  const first = open().load(projects)
  const files = () => [paths.settingsFile, paths.localFile].map((f) => readFileSync(f, 'utf8'))
  const before = files()
  // the first read had no codeMode key; the written file says it is on
  assert.deepEqual(open().load(projects), { ...first, codeMode: true, conciseOutput: false, threadManager: true, memoryReservePct: 15 })
  assert.deepEqual(files(), before)
})

test('with no file, the old per-project "permitir tudo" still migrates', (t) => {
  const { json, paths, open } = setup(t)
  const s = open().load([{ id: 'p1', allowAllThreads: true }] as unknown as typeof projects)
  assert.equal(s.allowAllThreads, true)
  assert.equal(json(paths.settingsFile).allowAllThreads, true)
  assert.equal(json(paths.settingsFile).theme, undefined)
})

test('a corrupt file is copied aside and the defaults apply, with the local state kept', (t) => {
  const { paths, json, put, open } = setup(t)
  put(paths.settingsFile, '{ quebrado')
  put(paths.localFile, { lastProjectId: 'p1' })
  const s = open().load(projects)
  assert.equal(s.lastProjectId, 'p1')
  assert.equal(s.allowAllThreads, undefined)
  assert.equal(readFileSync(`${paths.settingsFile}.bak`, 'utf8'), '{ quebrado')
  assert.equal(json(paths.settingsFile).codeMode, true)
})

test('what is saved is read back, each part in its file', (t) => {
  const { paths, json, open } = setup(t)
  const a = open()
  a.load(projects)
  a.update({ codeMode: false, conciseOutput: true, theme: 'papel', keepAwake: false })
  a.update({ lastProjectId: 'p1', remote: { enabled: true, port: 4000 } })
  a.setSkillsLibrary(' eu/kit ')
  const s = open().load(projects)
  assert.deepEqual([s.codeMode, s.theme, s.keepAwake, s.lastProjectId, s.skillsLibrary], [false, 'papel', false, 'p1', 'eu/kit'])
  assert.equal(s.conciseOutput, true)
  assert.deepEqual(s.remote, { enabled: true, port: 4000 })
  assert.equal(json(paths.settingsFile).remote, undefined)
  assert.equal(json(paths.localFile).codeMode, undefined)
})

test('turning idle compaction on and off keeps the hand-picked times', (t) => {
  const { open } = setup(t)
  const a = open()
  a.load(projects)
  a.update({ idleCompact: { minutes: 20 } })
  a.update({ idleCompact: { enabled: false } })
  assert.deepEqual(a.get().idleCompact, { enabled: false, minutes: 20, minTokens: 40_000 })
})

test('the memory reserve is kept between 5 and 50 percent', (t) => {
  const { paths, json, open } = setup(t)
  const a = open()
  a.load(projects)
  assert.deepEqual([a.update({ memoryReservePct: 2 }).memoryReservePct, a.update({ memoryReservePct: 90 }).memoryReservePct], [5, 50])
  a.update({ memoryReservePct: 20 })
  assert.equal(json(paths.settingsFile).memoryReservePct, 20)
  assert.equal(open().load(projects).memoryReservePct, 20)
})

test('an unknown theme is not saved; forgetting a project clears it', (t) => {
  const { open } = setup(t)
  const a = open()
  a.load(projects)
  a.update({ theme: 'neon' as 'papel', lastProjectId: 'p1' })
  assert.equal(a.get().theme, undefined)
  assert.equal(a.forgetProject('p1', {}).lastProjectId, undefined)
})

test('a hand edit is picked up, and state updates do not overwrite it', (t) => {
  const { paths, json, put, open } = setup(t)
  const a = open()
  a.load(projects)
  assert.deepEqual(a.reloadIfChanged(), { changed: false })
  put(paths.settingsFile, { ...json(paths.settingsFile), keepAwake: false })
  a.update({ lastProjectId: 'p1' })
  assert.equal(json(paths.settingsFile).keepAwake, false)
  assert.deepEqual(a.reloadIfChanged(), { changed: true })
  assert.equal(a.get().keepAwake, false)
})

test('a change made in the app keeps a hand edit it had not read yet', (t) => {
  const { paths, json, put, open } = setup(t)
  const a = open()
  a.load(projects)
  put(paths.settingsFile, { ...json(paths.settingsFile), keepAwake: false })
  a.update({ notifications: false })
  assert.deepEqual([json(paths.settingsFile).keepAwake, json(paths.settingsFile).notifications], [false, false])
})

test('a broken hand edit changes nothing, and is copied aside before being overwritten', (t) => {
  const { paths, put, open } = setup(t)
  const a = open()
  a.load(projects)
  a.update({ keepAwake: false })
  put(paths.settingsFile, '{ "keepAwake": tru')
  assert.match(a.reloadIfChanged().error ?? '', /JSON/)
  assert.equal(a.get().keepAwake, false)
  assert.equal(existsSync(`${paths.settingsFile}.bak`), false)
  a.update({ notifications: false })
  assert.equal(readFileSync(`${paths.settingsFile}.bak`, 'utf8'), '{ "keepAwake": tru')
})

test('the file to open exists even if someone deleted it', (t) => {
  const { paths, open } = setup(t)
  const a = open()
  a.load(projects)
  rmSync(paths.settingsFile)
  assert.equal(a.ensureFile(), paths.settingsFile)
  assert.ok(existsSync(paths.settingsFile))
})

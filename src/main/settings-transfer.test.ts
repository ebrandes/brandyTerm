import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSettingsStore } from './settings-store.ts'
import { exportSettings, importSettings } from './settings-transfer.ts'

/** one computer: its own data folder */
function computer(t: { after: (f: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-transfer-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createSettingsStore({ settingsFile: join(dir, 'settings.json'), localFile: join(dir, 'local-state.json'), themeFile: join(dir, 'window-theme.json') })
  store.load([])
  return { dir, store, out: join(dir, 'export.json') }
}

test('an export carries the preferences only: no state, paths or remote access', (t) => {
  const { dir, store, out } = computer(t)
  store.update({ theme: 'papel', codeMode: false, lastProjectId: 'p-secreto', remote: { enabled: true, port: 4545 } })
  store.setSkillsLibrary('eu/kit')
  exportSettings(store, out)
  const text = readFileSync(out, 'utf8')
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), [
    'allowAllThreads', 'codeMode', 'conciseOutput', 'idleCompact', 'idleCompactMinTokens', 'idleCompactMinutes', 'keepAwake', 'memoryReservePct', 'notifications', 'theme', 'threadManager', 'version'
  ])
  for (const secret of ['p-secreto', '4545', 'eu/kit', dir]) assert.ok(!text.includes(secret), secret)
})

test('an export includes a hand edit the app had not read yet', (t) => {
  const { store, out } = computer(t)
  writeFileSync(store.file, '{ "keepAwake": false }')
  exportSettings(store, out)
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).keepAwake, false)
})

test('what one computer exports, another imports, keeping its own state', (t) => {
  const mac = computer(t)
  mac.store.update({ theme: 'papel', codeMode: false, conciseOutput: true, notifications: false, idleCompact: { minutes: 9 } })
  exportSettings(mac.store, mac.out)
  const win = computer(t)
  win.store.update({ lastProjectId: 'p-win' })
  // Windows editors may save CRLF and a BOM
  writeFileSync(win.out, `\uFEFF${readFileSync(mac.out, 'utf8').replace(/\n/g, '\r\n')}`)
  const r = importSettings(win.store, win.out)
  assert.deepEqual([r.ok, r.ignored, r.invalid, r.applied.length], [true, [], [], 11])
  const s = win.store.get()
  assert.deepEqual([s.theme, s.codeMode, s.notifications, s.idleCompact?.minutes, s.lastProjectId], ['papel', false, false, 9, 'p-win'])
  assert.equal(s.conciseOutput, true)
})

test('unknown keys and bad values are reported; the rest applies', (t) => {
  const { store, out } = computer(t)
  writeFileSync(out, JSON.stringify({ foo: 1, remote: { enabled: true }, keepAwake: 'nao', theme: 'papel' }))
  assert.deepEqual(importSettings(store, out), { ok: true, applied: ['theme'], ignored: ['foo', 'remote'], invalid: ['keepAwake'] })
  assert.equal(store.get().remote, undefined)
  assert.equal(store.get().theme, 'papel')
})

test('a file that cannot be used changes nothing and explains why', (t) => {
  const { dir, store, out } = computer(t)
  const before = readFileSync(store.file, 'utf8')
  const cases: [string | null, RegExp][] = [['{ quebrado', /JSON/], ['[1]', /objeto/], [`{"x":"${'a'.repeat(70_000)}"}`, /grande/], [null, /ler/]]
  for (const [content, error] of cases) {
    if (content !== null) writeFileSync(out, content)
    const r = importSettings(store, content === null ? join(dir, 'nao-existe.json') : out)
    assert.equal(r.ok, false)
    assert.match(r.error ?? '', error)
    assert.equal(readFileSync(store.file, 'utf8'), before)
  }
  assert.equal(existsSync(`${store.file}.bak`), false)
})

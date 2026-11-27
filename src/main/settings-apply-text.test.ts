import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { settingsText } from '../shared/settings-file.ts'
import { createSettingsStore } from './settings-store.ts'
import { applySettingsText } from './settings-transfer.ts'

/** one computer: its own data folder */
function computer(t: { after: (f: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-apply-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createSettingsStore({ settingsFile: join(dir, 'settings.json'), localFile: join(dir, 'local-state.json'), themeFile: join(dir, 'window-theme.json') })
  store.load([])
  return { dir, store, saved: () => readFileSync(store.file, 'utf8') }
}

test('what one computer shows as JSON, another applies by pasting, keeping its own state', (t) => {
  const mac = computer(t)
  mac.store.update({ theme: 'papel', codeMode: false, idleCompact: { minutes: 9 } })
  const win = computer(t)
  win.store.update({ lastProjectId: 'p-win' })
  const r = applySettingsText(win.store, `\n  ${settingsText(mac.store.get()).replace(/\n/g, '\r\n')}\n`)
  assert.deepEqual([r.ok, r.ignored, r.invalid], [true, [], []])
  const s = win.store.get()
  assert.deepEqual([s.theme, s.codeMode, s.idleCompact?.minutes, s.lastProjectId], ['papel', false, 9, 'p-win'])
})

test('pasted unknown keys (remote access included) are ignored with a warning', (t) => {
  const { store } = computer(t)
  const r = applySettingsText(store, '{ "remote": { "enabled": true }, "foo": 1, "keepAwake": false, "codeMode": "sim" }')
  assert.deepEqual(r, { ok: true, applied: ['keepAwake'], ignored: ['remote', 'foo'], invalid: ['codeMode'] })
  assert.equal(store.get().remote, undefined)
})

test('pasted text that cannot be used changes nothing and explains why', (t) => {
  const { store, saved } = computer(t)
  const before = saved()
  const cases: [unknown, RegExp][] = [
    ['{ "keepAwake": false', /JSON/], ['', /JSON/], ['[1]', /objeto/], ['null', /objeto/],
    [`{"x":"${'a'.repeat(70_000)}"}`, /grande/], [undefined, /texto/]
  ]
  for (const [text, error] of cases) {
    const r = applySettingsText(store, text)
    assert.equal(r.ok, false)
    assert.match(r.error ?? '', error)
    assert.doesNotMatch(r.error ?? '', /arquivo/i)
    assert.equal(saved(), before)
  }
})

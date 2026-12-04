import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromFile, MAX_SETTINGS_BYTES, parseSettingsText, toFile } from './settings-file.ts'

const DEFAULTS = {
  version: 1,
  allowAllThreads: false,
  keepAwake: true,
  notifications: true,
  idleCompact: true,
  idleCompactMinutes: 4,
  idleCompactMinTokens: 40_000,
  codeMode: true,
  conciseOutput: false,
  threadManager: true,
  memoryReservePct: 15
}

test('empty settings write every switch explicitly, Code Mode on; no theme until one is known', () => {
  assert.deepEqual(toFile({}), DEFAULTS)
})

test('what is written reads back the same', () => {
  const mine = {
    theme: 'papel' as const,
    allowAllThreads: true,
    keepAwake: false,
    notifications: false,
    idleCompact: { enabled: false, minutes: 9, minTokens: 1000 },
    codeMode: false,
    conciseOutput: true,
    threadManager: false,
    memoryReservePct: 25
  }
  const r = parseSettingsText(JSON.stringify(toFile(mine)))
  assert.ok(r.ok)
  assert.deepEqual(r.patch, mine)
  assert.deepEqual([r.ignored, r.invalid], [[], []])
})

test('state, machine data and anything outside the table never reach the file', () => {
  const out = toFile({
    lastProjectId: 'p1',
    lastSeen: { p1: '2026-01-01T00:00:00Z' },
    remote: { enabled: true, port: 4000 },
    skillsLibrary: '/Users/x/skills',
    token: 'segredo'
  } as Parameters<typeof toFile>[0])
  assert.deepEqual(out, DEFAULTS)
})

test('a file that is not a JSON object is refused without throwing', () => {
  for (const text of ['{ quebrado', '[1,2]', 'null', '"x"', '7', '', ' '.repeat(MAX_SETTINGS_BYTES) + '{}']) {
    const r = parseSettingsText(text)
    assert.equal(r.ok, false, text.slice(0, 20))
    assert.ok(!r.ok && r.error)
  }
})

test('a BOM, as Windows editors may add, is accepted', () => {
  assert.equal(parseSettingsText('\uFEFF{"keepAwake":false}').ok, true)
})

test('unknown keys are ignored and named, machine keys included', () => {
  const r = fromFile({ version: 1, foo: 1, remote: { enabled: true }, __proto: 2, toString: 3, keepAwake: false })
  assert.deepEqual(r.ignored, ['foo', 'remote', '__proto', 'toString'])
  assert.deepEqual(r.patch, { keepAwake: false })
})

test('the concise style is imported as written and a non boolean is refused', () => {
  assert.deepEqual(fromFile({ conciseOutput: true }).patch, { conciseOutput: true })
  assert.deepEqual(fromFile({ conciseOutput: 'sim' }).invalid, ['conciseOutput'])
})

test('a wrong type or an out of range value is not applied', () => {
  const r = fromFile({ keepAwake: 'sim', theme: 'neon', idleCompactMinutes: 0, idleCompactMinTokens: -1, codeMode: 1, notifications: false })
  assert.deepEqual(r.invalid, ['keepAwake', 'theme', 'idleCompactMinutes', 'idleCompactMinTokens', 'codeMode'])
  assert.deepEqual(r.patch, { notifications: false })
  assert.deepEqual(fromFile({ idleCompactMinutes: 121 }).invalid, ['idleCompactMinutes'])
  assert.deepEqual(fromFile({ idleCompactMinutes: 2.5 }).invalid, ['idleCompactMinutes'])
})

test('one idle value alone only touches that value', () => {
  assert.deepEqual(fromFile({ idleCompactMinutes: 10 }).patch, { idleCompact: { minutes: 10 } })
})

test('the memory reserve is a whole percentage from 5 to 50', () => {
  assert.deepEqual(fromFile({ memoryReservePct: 30 }).patch, { memoryReservePct: 30 })
  for (const bad of [4, 51, 12.5, '15']) assert.deepEqual(fromFile({ memoryReservePct: bad }).invalid, ['memoryReservePct'], String(bad))
})

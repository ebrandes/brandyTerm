import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createCipheriv, createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cookieValue, decryptV10, deriveMacKey } from './chrome-crypto.ts'
import type { CookieInput } from './chrome-rows.ts'
import { importFromChrome, importInfo } from './import-chrome.ts'
import { originOf, PasswordStore } from './password-store.ts'

const key = deriveMacKey('peanuts')
const seal = (plain: Buffer): Buffer => {
  const c = createCipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '))
  return Buffer.concat([Buffer.from('v10'), c.update(plain), c.final()])
}
const bound = (host: string, value: string) => Buffer.concat([createHash('sha256').update(host).digest(), Buffer.from(value)])
const fakeCipher = {
  available: () => true,
  encrypt: (s: string) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)).toString('base64'),
  decrypt: (s: string) => Buffer.from([...Buffer.from(s, 'base64')].map((b) => b ^ 0x5a)).toString()
}

test('v10 values decrypt with the Keychain-derived key; other formats and keys do not', () => {
  // known vector: PBKDF2-SHA1("peanuts", "saltysalt", 1003, 16)
  assert.equal(key.toString('hex'), 'd9a09d499b4e1b7461f28e67972c6dbd')
  assert.equal(decryptV10(seal(Buffer.from('abc')), key)?.toString(), 'abc')
  assert.equal(decryptV10(Buffer.concat([Buffer.from('v20'), Buffer.alloc(32)]), key), null)
  assert.notEqual(decryptV10(seal(Buffer.from('abc')), deriveMacKey('other'))?.toString(), 'abc')
  assert.equal(cookieValue(bound('.a.com', 'v'), '.a.com', 24), 'v')
  assert.equal(cookieValue(bound('.a.com', 'v'), '.b.com', 24), null)
  assert.equal(cookieValue(Buffer.from('v'), '.a.com', 23), 'v')
})

test('passwords only match https (or local) pages of the exact origin', () => {
  assert.equal(originOf('https://a.com/login?x=1'), 'https://a.com')
  assert.equal(originOf('http://localhost:3000/'), 'http://localhost:3000')
  assert.equal(originOf('http://a.com'), null)
  assert.equal(originOf('android://x@com.app/'), null)
})

test('Windows is blocked with the reason, and nothing is read', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'brandy-imp-'))
  const passwords = new PasswordStore(join(dir, 'p.json'), fakeCipher)
  assert.match(importInfo({ passwords, platform: 'win32' }).reason ?? '', /app-bound/)
  const r = await importFromChrome({ profileId: 'Default', cookies: true, passwords: true },
    { passwords, platform: 'win32', setCookie: async () => assert.fail(), flush: async () => {}, secret: async () => assert.fail() })
  assert.equal(r.ok, false)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('a macOS profile imports cookies and passwords, and the password file holds no plain text', { skip: !fs.existsSync('/usr/bin/sqlite3') }, async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'brandy-imp-'))
  const profile = join(root, 'Default')
  fs.mkdirSync(profile)
  fs.writeFileSync(join(root, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Eu' }, '..': {} } } }))
  const sql = (db: string, text: string) => execFileSync('/usr/bin/sqlite3', [join(profile, db), text])
  const hex = (b: Buffer) => `X'${b.toString('hex')}'`
  const future = (Math.floor(Date.now() / 1000) + 86400 + 11644473600) * 1_000_000
  const cookie = (host: string, name: string, sealed: Buffer, expires: number, part = '') =>
    `INSERT INTO cookies VALUES ('${host}','${name}','',${hex(sealed)},'/',1,1,1,${expires},1,'${part}');`
  sql('Cookies',
    "CREATE TABLE meta(key TEXT, value TEXT); INSERT INTO meta VALUES('version','24');" +
    'CREATE TABLE cookies(host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, path TEXT, is_secure INT, is_httponly INT, samesite INT, expires_utc INT, has_expires INT, top_frame_site_key TEXT);' +
    cookie('.a.com', 'sid', seal(bound('.a.com', 'token')), future) +
    cookie('b.com', '__Host-x', seal(bound('b.com', 'h')), future) +
    cookie('.a.com', 'old', seal(bound('.a.com', 'z')), 13_000_000_000_000_000) +
    cookie('.a.com', 'part', seal(bound('.a.com', 'z')), future, 'https://c.com'))
  sql('Login Data',
    'CREATE TABLE logins(origin_url TEXT, username_value TEXT, password_value BLOB, blacklisted_by_user INT);' +
    `INSERT INTO logins VALUES('https://a.com/in','eu',${hex(seal(Buffer.from('s3cr3t-pass')))},0);`)

  const file = join(root, 'p.json')
  const passwords = new PasswordStore(file, fakeCipher)
  const jar: CookieInput[] = []
  const deps = { passwords, platform: 'darwin', root, secret: async () => 'peanuts', setCookie: async (c: CookieInput) => void jar.push(c), flush: async () => {} }
  assert.deepEqual(importInfo(deps).profiles, [{ id: 'Default', name: 'Eu' }])
  const r = await importFromChrome({ profileId: 'Default', cookies: true, passwords: true }, deps)
  assert.deepEqual(r, { ok: true, cookies: 2, cookiesSkipped: 2, passwords: 1, passwordsSkipped: 0 })
  assert.deepEqual(jar.map((c) => [c.name, c.value, c.domain, c.url, c.sameSite]),
    [['sid', 'token', '.a.com', 'https://a.com/', 'lax'], ['__Host-x', 'h', undefined, 'https://b.com/', 'lax']])
  assert.ok(Math.abs((jar[0].expirationDate ?? 0) - Date.now() / 1000 - 86400) < 5)
  assert.deepEqual(passwords.usernames('https://a.com/other'), ['eu'])
  assert.deepEqual(passwords.usernames('https://evil.a.com/'), [])
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /s3cr3t/)
  assert.equal(new PasswordStore(file, fakeCipher).passwordFor('https://a.com', 'eu'), 's3cr3t-pass')
  assert.equal((await importFromChrome({ profileId: '../x', cookies: true, passwords: false }, deps)).ok, false)
  passwords.clear()
  assert.equal(fs.existsSync(file), false)
  fs.rmSync(root, { recursive: true, force: true })
})

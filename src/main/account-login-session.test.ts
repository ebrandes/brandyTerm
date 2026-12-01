import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LoginReader } from './account-login-session.ts'
import { scanLogin } from './account-login-scan.ts'

const TOKEN = 'sk-ant-oat01-' + 'Ab3_-'.repeat(19)

/** the text of a real success screen with a made-up token; stray characters sit where spaces belong */
const SCREEN = [
  ' √ Long-lived authentication token created',
  '',
  ' Your OAuth token (valid for 1 year):',
  '',
  ` ${TOKEN}iStorepthiswtoken1securely. You won't be able to see it again.`,
  ' Use this token by setting: export CLAUDE_CODE_OAUTH_TOKEN=<token>',
  '─You─can─revoke─it─later─at─https://claude.ai/settings/claude-code'
].join('\r\n')

function reader() {
  const seen = { tokens: [] as string[], ends: [] as (string | undefined)[] }
  const r = new LoginReader({
    token: (t) => seen.tokens.push(t),
    progress: () => {},
    failed: (error) => seen.ends.push(error)
  })
  return { r, seen }
}

test('the success screen with stray characters glued to the token is read', () => {
  assert.equal(scanLogin(SCREEN).token, TOKEN)
})

test('stray characters delivered as cursor moves are read too', () => {
  const raw = `\x1b[7;2H${TOKEN}\x1b[9;1H\x1b[1CStore\x1b[1Cthis\x1b[1Ctoken\x1b[1Csecurely.`
  assert.equal(scanLogin(raw).token, TOKEN)
})

test('a word glued straight to the token never shortens it', () => {
  assert.notEqual(scanLogin(`${TOKEN}\x1b[1mStore this token securely.\r\n`).token, TOKEN.slice(0, -1))
})

test('the token is saved once, as soon as the screen shows it', () => {
  const { r, seen } = reader()
  r.data(SCREEN)
  r.data('\r\n')
  r.end()
  assert.deepEqual(seen, { tokens: [TOKEN], ends: [] })
})

test('a process that ends right after the token still saves it', () => {
  const { r, seen } = reader()
  r.data(`Your OAuth token (valid for 1 year):\r\n\r\n ${TOKEN}`)
  assert.deepEqual(seen.tokens, [])
  r.end()
  assert.deepEqual(seen, { tokens: [TOKEN], ends: [] })
})

test('output that arrives after the process ended is still read', () => {
  const { r, seen } = reader()
  r.end()
  r.data(SCREEN)
  assert.deepEqual(seen.tokens, [TOKEN])
})

test('a process that ends without a token reports what the CLI said', () => {
  const { r, seen } = reader()
  r.data('OAuth error: invalid code')
  r.end()
  assert.deepEqual(seen, { tokens: [], ends: ['OAuth error: invalid code'] })
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanPty, LoginAttempts, loginCodeInput, scanLogin } from './account-login-scan.ts'

// Fixtures follow the output of `claude setup-token` as Windows ConPTY re-encodes it: spaces
// become cursor-forward (ESC[1C) and line changes become cursor positioning (ESC[row;colH).
// Token and link are made up.
const TOKEN = 'sk-ant-oat01-' + 'Ab3_-'.repeat(19)
const URL = 'https://claude.ai/oauth/authorize?' + 'k'.repeat(43)
const conpty = (s: string) => s.replace(/ /g, '\x1b[1C')
const link = (shown: string) => `\x1b]8;id=1abc;${URL}\x1b\\${shown}\x1b]8;;\x1b\\`

const SUCCESS =
  '\x1b[3;1H' + conpty('Your OAuth token (valid for 1 year):') +
  '\x1b[33m\x1b[5;1H' + TOKEN +
  '\x1b[m\x1b[7;1H' + conpty("Store this token securely. You won't be able to see it again.") +
  '\x1b[9;1H' + conpty('Use this token by setting: export CLAUDE_CODE_OAUTH_TOKEN=<token>')

test('Windows: takes the exact token when the next line is reached by cursor positioning', () => {
  assert.equal(scanLogin(SUCCESS).token, TOKEN)
})

test('Windows: the token is not glued to the text of the following line', () => {
  assert.equal(scanLogin(`\x1b[5;1H${TOKEN}\x1b[K\x1b[7;1HStore this token`).token, TOKEN)
})

test('macOS: colored token followed by a plain line break', () => {
  assert.equal(scanLogin(`\x1b[33m${TOKEN}\x1b[39m\r\n\r\nStore this token`).token, TOKEN)
})

test('a token cut between two chunks counts only when complete', () => {
  const half = SUCCESS.indexOf(TOKEN) + 40
  assert.equal(scanLogin(SUCCESS.slice(0, half)).token, undefined)
  assert.equal(scanLogin(SUCCESS.slice(0, half) + '\x1b[').token, undefined)
  assert.equal(scanLogin(SUCCESS).token, TOKEN)
})

test('link: from the terminal hyperlink, even when the visible text is broken up', () => {
  const raw = '\x1b[7;1H' + link(URL.slice(0, 40) + '\x1b[8;1H' + URL.slice(40)) + '\r\n'
  assert.equal(scanLogin(raw).url, URL)
})

test('link: from plain text when there is no hyperlink, only once complete', () => {
  assert.equal(scanLogin(`\x1b[7;1H${URL.slice(0, 50)}`).url, undefined)
  assert.equal(scanLogin(`\x1b[7;1H${URL}\x1b[9;1HPaste code`).url, URL)
})

const ERROR =
  `\x1b[7;1H${link(URL)}\x1b[5;2H` +
  conpty("✘ OAuth error: That code wasn't accepted. Sign in again to get a new code.") +
  '\x1b[7;2H' + conpty('Press Enter to retry')

test("the CLI's own error line is reported", () => {
  assert.equal(scanLogin(ERROR).error, "OAuth error: That code wasn't accepted. Sign in again to get a new code.")
})

test('an error followed by a new sign-in link is no longer current', () => {
  assert.equal(scanLogin(`${ERROR}\x1b[2J\x1b[7;1H${URL}\r\n`).error, undefined)
})

test('cleanPty keeps words and lines apart', () => {
  assert.equal(cleanPty('a\x1b[1Cb\x1b[33mc\x1b[m\x1b[4;1Hd\x1b]0;title\x07'), 'a bc\nd')
})

test('a late exit of a replaced or cancelled attempt does not count', () => {
  const attempts = new LoginAttempts()
  const first = attempts.begin()
  assert.equal(attempts.isCurrent(first), true)
  const second = attempts.begin()
  assert.equal(attempts.isCurrent(first), false)
  assert.equal(attempts.isCurrent(second), true)
})

test('the pasted code is typed as one line followed by Enter', () => {
  assert.equal(loginCodeInput('  abc-123#state_4\n'), 'abc-123#state_4\r')
  assert.throws(() => loginCodeInput('  '))
  assert.throws(() => loginCodeInput('abc\rdef'))
  assert.throws(() => loginCodeInput('abc\x03'))
})


for (const [name, move] of [
  ['cursor to column', '\x1b[1G'],
  ['cursor up', '\x1b[2A'],
  ['cursor back', '\x1b[80D'],
  ['next line (ESC E)', '\x1bE'],
  ['index (ESC D)', '\x1bD'],
  ['reverse index (ESC M)', '\x1bM']
]) {
  test(`the token is not glued to text reached by: ${name}`, () => {
    assert.equal(scanLogin(`\x1b[5;1H${TOKEN}${move}Store this token`).token, TOKEN)
  })
}

test('a token cut short by a skipped cell is not accepted', () => {
  assert.equal(scanLogin(`${TOKEN.slice(0, 50)} ${TOKEN.slice(50)}\r\n`).token, undefined)
})

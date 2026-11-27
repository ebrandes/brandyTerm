import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveActionCli } from './agent-actions-cli.ts'

function npmDir() {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-npm-'))
  // the Node installer's shim: its last quoted .js is built from a batch variable
  writeFileSync(join(dir, 'npm.cmd'), 'SET "NPM_PREFIX_NPM_CLI_JS=%%F\\node_modules\\npm\\bin\\npm-cli.js"\r\n"%NODE_EXE%" "%NPM_CLI_JS%" %*\r\n')
  mkdirSync(join(dir, 'node_modules', 'npm', 'bin'), { recursive: true })
  writeFileSync(join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), '')
  return dir
}

test('on Windows npm runs through node, not through its .cmd', () => {
  const dir = npmDir()
  try {
    const js = join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js')
    assert.deepEqual(resolveActionCli('npm', { path: dir, platform: 'win32' }), { cmd: 'node', prefix: [js] })
    writeFileSync(join(dir, 'node.exe'), '')
    assert.deepEqual(resolveActionCli('npm', { path: dir, platform: 'win32' }), { cmd: join(dir, 'node.exe'), prefix: [js] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('elsewhere it is the usual lookup', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-cli-'))
  try {
    writeFileSync(join(dir, 'codex'), '')
    assert.deepEqual(resolveActionCli('codex', { path: dir, platform: 'darwin' }), { cmd: join(dir, 'codex'), prefix: [] })
    assert.equal(resolveActionCli('npm', { path: dir, platform: 'win32' }), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

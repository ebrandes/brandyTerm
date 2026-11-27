import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { claudeEnv, codeModeEnv, codeModeSettings, setCodeMode } from './adapters/claude-env.ts'
import { runSettings } from './adapters/claude-settings.ts'
import { buildOptions } from './adapters/claude-sdk.ts'
import { claudeAdapter } from './adapters/claude.ts'
import { codexAdapter } from './adapters/codex.ts'

const VAR = 'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE'
const canUse: CanUseTool = async () => ({ behavior: 'deny', message: 'x' })

test('every Claude run gets Code Mode', () => {
  assert.equal(claudeEnv({}, {})[VAR], '1')
})

test('the value the user set wins, even an empty or off one', () => {
  for (const mine of ['0', '', 'false', '1']) {
    assert.equal(claudeEnv({}, { [VAR]: mine })[VAR], mine)
    assert.deepEqual(codeModeEnv({ [VAR]: mine }), {})
  }
})

test('Windows matches the name in any case, Mac does not', () => {
  const base = { [VAR.toLowerCase()]: '0' }
  assert.deepEqual(codeModeEnv(base, 'win32'), {})
  assert.deepEqual(codeModeEnv(base, 'darwin'), { [VAR]: '1' })
})

test('an SDK run (threads, coordinator) passes it in options.env, with or without the gateway', () => {
  for (const tools of ['work', 'readonly'] as const) {
    const o = buildOptions({ cwd: '/w', prompt: 'x', tools, thread: { projectId: 'p', threadId: 't' } }, claudeEnv({}, {}), canUse)
    assert.equal(o.env?.[VAR], '1', tools)
    assert.equal(JSON.parse(o.settings as string).env[VAR], '1', tools)
  }
})

test('--settings carries the value of the run environment, so the user still wins', () => {
  for (const tools of ['none', 'readonly', 'work', 'scan'] as const) {
    for (const rtk of [null, '/bin/rtk']) {
      assert.deepEqual(JSON.parse(runSettings(tools, rtk, claudeEnv({}, {}))).env, { [VAR]: '1' }, tools)
      assert.deepEqual(JSON.parse(runSettings(tools, rtk, claudeEnv({}, { [VAR]: '0' }))).env, { [VAR]: '0' }, tools)
    }
  }
  assert.deepEqual(codeModeSettings({ [VAR.toLowerCase()]: '0' }, 'win32').env, { [VAR]: '0' })
  const o = buildOptions({ cwd: '/w', prompt: 'x', tools: 'work' }, claudeEnv({}, { [VAR]: '' }), canUse)
  assert.equal(JSON.parse(o.settings as string).env[VAR], '')
})

/** Runs an adapter against a fake CLI that records the variable it was started with. */
async function seenBy(name: 'claude' | 'codex', adapter: typeof claudeAdapter): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-code-mode-'))
  const out = join(dir, 'seen')
  writeFileSync(join(dir, name), `#!/bin/sh\ncat >/dev/null 2>&1\nprintf '%s' "\${${VAR}-unset}" > '${out}'\nprintf '%s\\n' "$@" > '${out}.args'\n`)
  chmodSync(join(dir, name), 0o755)
  const { PATH } = process.env
  process.env.PATH = `${dir}:${PATH}`
  try {
    await adapter.run({ cwd: dir, prompt: 'x', tools: 'none' }, () => {}).done
    const args = readFileSync(`${out}.args`, 'utf8').split('\n')
    const at = args.indexOf('--settings')
    if (name === 'claude') assert.equal(JSON.parse(args[at + 1]!).env[VAR], '1')
    else assert.ok(!args.join(' ').includes(VAR))
    return readFileSync(out, 'utf8')
  } finally {
    process.env.PATH = PATH
    rmSync(dir, { recursive: true, force: true })
  }
}

test('a CLI run (runOnce, summaries) starts the process with it; Codex does not get it', { skip: process.platform === 'win32' }, async () => {
  const mine = process.env[VAR]
  delete process.env[VAR]
  try {
    assert.equal(await seenBy('claude', claudeAdapter), '1')
    assert.equal(await seenBy('codex', codexAdapter), 'unset')
    assert.equal(process.env[VAR], undefined)
  } finally {
    if (mine !== undefined) process.env[VAR] = mine
  }
})

/** the user turned Code Mode off in the app's settings */
async function withCodeModeOff(body: () => void | Promise<void>): Promise<void> {
  setCodeMode(() => false)
  try {
    await body()
  } finally {
    setCodeMode(() => true)
  }
}

test('turned off in the settings, the app adds the variable nowhere', () =>
  withCodeModeOff(() => {
    assert.equal(claudeEnv({}, {})[VAR], undefined)
    assert.deepEqual(codeModeEnv({}), {})
    assert.deepEqual(codeModeSettings({}), { env: {} })
    for (const tools of ['none', 'readonly', 'work', 'scan'] as const) {
      assert.deepEqual(JSON.parse(runSettings(tools, null, claudeEnv({}, {}))).env, {}, tools)
    }
    const o = buildOptions({ cwd: '/w', prompt: 'x', tools: 'work' }, claudeEnv({}, {}), canUse)
    assert.equal(o.env?.[VAR], undefined)
    assert.equal(JSON.parse(o.settings as string).env[VAR], undefined)
  }))

test('turned off, a variable the user set still applies', () =>
  withCodeModeOff(() => {
    assert.equal(claudeEnv({}, { [VAR]: '1' })[VAR], '1')
    assert.deepEqual(codeModeSettings({ [VAR]: '1' }).env, { [VAR]: '1' })
  }))

test('the switch is read on each run', async () => {
  await withCodeModeOff(() => assert.equal(claudeEnv({}, {})[VAR], undefined))
  assert.equal(claudeEnv({}, {})[VAR], '1')
})

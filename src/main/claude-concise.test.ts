import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { CONCISE_STYLE, conciseStyle, setConciseOutput } from './adapters/claude-style.ts'
import { buildOptions } from './adapters/claude-sdk.ts'
import { claudeAdapter } from './adapters/claude.ts'
import { codexAdapter } from './adapters/codex.ts'
import type { AgentAdapter, RunOpts } from './adapters/types.ts'

const PLUGIN = resolve('resources/output-style')
const THREAD = { projectId: 'p', threadId: 't' }
const canUse: CanUseTool = async () => ({ behavior: 'deny', message: 'x' })
const base: RunOpts = { cwd: '/w', prompt: 'x', tools: 'work', thread: THREAD, plugins: ['/plug/a'] }

const sdk = (opts: RunOpts) => {
  const o = buildOptions(opts, {}, canUse)
  return { style: JSON.parse(o.settings as string).outputStyle, plugins: o.plugins?.map((p) => p.path) }
}

async function turnedOn(body: () => void | Promise<void>): Promise<void> {
  setConciseOutput(() => true)
  try {
    await body()
  } finally {
    setConciseOutput(() => false)
  }
}

test('the shipped style keeps the coding instructions and the markers the app reads', () => {
  const manifest = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'))
  const text = readFileSync(join(PLUGIN, 'output-styles', 'conciso.md'), 'utf8')
  // Claude Code only finds a plugin style by "plugin:style"; any other name silently means Default
  assert.equal(CONCISE_STYLE, `${manifest.name}:${/^name: (.+)$/m.exec(text)![1]}`)
  assert.match(text, /^keep-coding-instructions: true$/m)
  assert.doesNotMatch(text, /force-for-plugin/)
  for (const mark of ['RESUMO:', 'PENDENTE:', 'PERGUNTA:', 'OPCOES:']) assert.ok(text.includes(mark), mark)
})

test('off by default: no run gets the style or its plugin', () => {
  assert.equal(conciseStyle(base), null)
  assert.deepEqual(sdk(base), { style: undefined, plugins: ['/plug/a'] })
})

test('turned on, a thread run gets the style and the plugin that ships it', () =>
  turnedOn(() => {
    assert.deepEqual(sdk(base), { style: CONCISE_STYLE, plugins: ['/plug/a', PLUGIN] })
    assert.deepEqual(base.plugins, ['/plug/a'])
  }))

test('turned on, runs that are not a thread (coordinator, router, memory, scan) do not get it', () =>
  turnedOn(() => {
    for (const tools of ['none', 'scan'] as const) {
      const opts: RunOpts = { cwd: '/w', prompt: 'x', tools, keepAlive: 'p', schema: {} }
      assert.deepEqual(sdk(opts), { style: undefined, plugins: [] }, tools)
    }
  }))

test('without the plugin folder the style is not asked for', () =>
  turnedOn(() => {
    assert.equal(conciseStyle(base, ['/nao/existe']), null)
  }))

/** Runs an adapter against a fake CLI and returns the arguments it was started with. */
async function argsOf(name: 'claude' | 'codex', adapter: AgentAdapter, opts: Partial<RunOpts>): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-concise-'))
  const out = join(dir, 'args')
  writeFileSync(join(dir, name), `#!/bin/sh\ncat >/dev/null 2>&1\nprintf '%s\\n' "$@" > '${out}'\n`)
  chmodSync(join(dir, name), 0o755)
  const { PATH } = process.env
  process.env.PATH = `${dir}:${PATH}`
  try {
    await adapter.run({ cwd: dir, prompt: 'x', tools: 'readonly', ...opts }, () => {}).done
    return readFileSync(out, 'utf8').split('\n')
  } finally {
    process.env.PATH = PATH
    rmSync(dir, { recursive: true, force: true })
  }
}

const styleOf = (args: string[]) => JSON.parse(args[args.indexOf('--settings') + 1]!).outputStyle

test('a CLI thread run (plan, report) passes it only while the switch is on', { skip: process.platform === 'win32' }, async () => {
  const off = await argsOf('claude', claudeAdapter, { thread: THREAD })
  assert.equal(styleOf(off), undefined)
  assert.ok(!off.includes(PLUGIN))
  await turnedOn(async () => {
    const on = await argsOf('claude', claudeAdapter, { thread: THREAD })
    assert.equal(styleOf(on), CONCISE_STYLE)
    assert.equal(on[on.indexOf(PLUGIN) - 1], '--plugin-dir')
    const other = await argsOf('claude', claudeAdapter, { tools: 'none' })
    assert.equal(styleOf(other), undefined)
    assert.ok(!other.includes(PLUGIN))
  })
})

test('Codex never gets it', { skip: process.platform === 'win32' }, () =>
  turnedOn(async () => {
    const args = (await argsOf('codex', codexAdapter, { thread: THREAD })).join(' ')
    for (const mine of [CONCISE_STYLE, PLUGIN, 'outputStyle']) assert.ok(!args.includes(mine), mine)
  }))

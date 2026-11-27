import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexArgs } from './codex.ts'

const base = { cwd: '/w', prompt: 'x', tools: 'none' as const }

test('a locked run switches every tool off and skips the user config and hooks, new or resumed', () => {
  for (const o of [{ ...base, locked: true }, { ...base, locked: true, sessionId: 's' }]) {
    const a = codexArgs(o, ['-c', 'hooks.Stop=[]'])
    for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins', 'multi_agent', 'view_image', 'code_mode_host']) {
      assert.equal(a[a.indexOf(f) - 1], '--disable', f)
    }
    for (const f of ['web_search="disabled"', '--ignore-user-config', '--ignore-rules']) assert.ok(a.includes(f), f)
    assert.equal(a.some((x) => x.startsWith('hooks.')), false)
    assert.equal(a.at(-1), '-')
  }
})

test('other runs are unchanged by the lock', () => {
  const a = codexArgs(base)
  assert.equal(a.includes('--disable'), false)
  assert.equal(a.includes('--ignore-user-config'), false)
})

test('a locked run with tools is a programming error', () => {
  assert.throws(() => codexArgs({ ...base, tools: 'work', locked: true }))
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexArgs } from './codex.ts'
import { BROWSER_TOOL_NAMES } from '../connectors/browser-tools.ts'
import { SKILL_TOOLS } from '../connectors/gateway-protocol.ts'
import { codexCleared } from './codex-approval.ts'
import { setGatewayProvider } from './gateway-launch.ts'

const env = { ELECTRON_RUN_AS_NODE: '1', BRANDY_GATEWAY_SOCKET: '/s', BRANDY_GATEWAY_TOKEN: 'tok' }
const thread = { projectId: 'p', threadId: 't' }
const base = { cwd: '/w', prompt: 'x' }

test('codex work thread gets the gateway before the final -', () => {
  setGatewayProvider(() => ({ command: '/e', args: ['/g.js'], env }))
  const a = codexArgs({ ...base, tools: 'work', thread })
  assert.equal(a.at(-1), '-')
  const pairs = [
    'mcp_servers.brandy.command="/e"',
    'mcp_servers.brandy.args=["/g.js"]',
    'mcp_servers.brandy.env={ ELECTRON_RUN_AS_NODE = "1", BRANDY_GATEWAY_SOCKET = "/s", BRANDY_GATEWAY_TOKEN = "tok" }',
    'mcp_servers.brandy.tool_timeout_sec=960'
  ]
  for (const p of pairs) {
    const i = a.indexOf(p)
    assert.ok(i > 0 && i < a.length - 1, p)
    assert.equal(a[i - 1], '-c')
  }
})

test("codex clears connector, app and browser tools from its own approval, not the skills ones", () => {
  setGatewayProvider(() => ({ command: '/e', args: ['/g.js'], env }))
  for (const o of [{ ...base, tools: 'work' as const, thread }, { ...base, tools: 'work' as const, thread, sessionId: 's' }]) {
    const cleared = codexArgs(o).filter((x) => x.includes('approval_mode'))
    assert.deepEqual(cleared, codexCleared(false).map((n) => `mcp_servers.brandy.tools.${n}.approval_mode="approve"`))
    for (const n of ['list_connectors', 'connector_tools', 'call_connector', 'app_status', 'queue_apply', ...BROWSER_TOOL_NAMES]) assert.ok(codexCleared(false).includes(n), n)
    for (const n of SKILL_TOOLS) assert.equal(codexCleared(false).includes(n.name), false, n.name)
  }
  assert.equal(codexArgs({ ...base, tools: 'readonly', thread }).some((x) => x.includes('approval_mode')), false)
})

test('codex escapes a Windows pipe path', () => {
  setGatewayProvider(() => ({ command: '/e', args: ['/g.js'], env: { ...env, BRANDY_GATEWAY_SOCKET: '\\\\.\\pipe\\x' } }))
  const a = codexArgs({ ...base, tools: 'work', thread })
  assert.ok(a.some((x) => x.includes('BRANDY_GATEWAY_SOCKET = "\\\\\\\\.\\\\pipe\\\\x"')))
})

test('codex non-work runs and runs without a thread never get the gateway', () => {
  setGatewayProvider(() => ({ command: '/e', args: ['/g.js'], env }))
  for (const o of [
    { ...base, tools: 'readonly' as const, thread },
    { ...base, tools: 'none' as const, thread },
    { ...base, tools: 'work' as const }
  ]) assert.equal(codexArgs(o).some((x) => x.includes('mcp_servers.brandy')), false)
})

test('hook arguments go before the final -, in new and resumed runs; without them nothing changes', () => {
  const hooks = ['-c', 'hooks.Stop=[]']
  for (const o of [{ ...base, tools: 'work' as const }, { ...base, tools: 'readonly' as const, sessionId: 's' }]) {
    const plain = codexArgs(o)
    assert.deepEqual(codexArgs(o, hooks), [...plain.slice(0, -1), ...hooks, '-'])
    assert.equal(plain.some((x) => x.startsWith('hooks.')), false)
  }
})

const localNet = [
  'sandbox_workspace_write.network_access=true',
  'features.network_proxy.enabled=true',
  'features.network_proxy.allow_local_binding=true'
]

test('codex work runs may serve on localhost, in new and resumed runs, keeping the sandbox', () => {
  for (const [o, sandbox] of [
    [{ ...base, tools: 'work' as const }, 'workspace-write'],
    [{ ...base, tools: 'work' as const, sessionId: 's' }, 'sandbox_mode="workspace-write"']
  ] as const) {
    const a = codexArgs(o)
    assert.ok(a.includes(sandbox))
    for (const v of localNet) {
      const i = a.indexOf(v)
      assert.ok(i > 0 && i < a.length - 1, v)
      assert.equal(a[i - 1], '-c')
    }
    assert.equal(a.some((x) => x.includes('danger') || x.includes('network_proxy.domains')), false)
  }
})

test('codex read-only and text runs get no network at all', () => {
  for (const tools of ['readonly', 'none'] as const)
    for (const sessionId of [undefined, 's'])
      assert.equal(codexArgs({ ...base, tools, sessionId }).some((x) => x.includes('network')), false)
})

test('codex work runs never bypass the sandbox or set an approval policy, with allow-all or without', () => {
  for (const [sessionId, allowAll] of [[undefined, false], ['s', false], [undefined, true], ['s', true]] as const) {
    const a = codexArgs({ ...base, tools: 'work', thread, sessionId, allowAll })
    for (const bad of ['danger-full-access', '--dangerously-bypass-approvals-and-sandbox', '--full-auto', 'approval_policy'])
      assert.equal(a.some((x) => x.includes(bad)), false, bad)
  }
})

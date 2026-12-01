// The project's "permitir tudo" on codex's command line: internet and the gateway tools cleared.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexArgs } from './codex.ts'
import { setGatewayProvider } from './gateway-launch.ts'
import { LOCAL_NET, OPEN_NET } from './codex-net.ts'
import { BROWSER_TOOL_NAMES } from '../connectors/browser-tools.ts'
import { APP_TOOLS, GATEWAY_TOOL_NAMES, SKILL_TOOLS, TOOLS } from '../connectors/gateway-protocol.ts'

const thread = { projectId: 'p', threadId: 't' }
const work = { cwd: '/w', prompt: 'x', tools: 'work' as const, thread }
const gateway = () => setGatewayProvider(() => ({ command: '/e', args: ['/g.js'], env: { BRANDY_GATEWAY_SOCKET: '/s' } }))
const approval = (n: string) => `mcp_servers.brandy.tools.${n}.approval_mode="approve"`

/** the whole command line without allow-all: the same as before the flag existed */
const closed = (head: string[], sandbox: string[]) => [
  ...head, '--json', '--skip-git-repo-check', ...sandbox,
  ...[
    'sandbox_workspace_write.network_access=true',
    'features.network_proxy.enabled=true',
    'features.network_proxy.allow_local_binding=true',
    'mcp_servers.brandy.command="/e"',
    'mcp_servers.brandy.args=["/g.js"]',
    'mcp_servers.brandy.env={ BRANDY_GATEWAY_SOCKET = "/s" }',
    'mcp_servers.brandy.tool_timeout_sec=960',
    ...[...[...TOOLS, ...APP_TOOLS].map((t) => t.name), ...BROWSER_TOOL_NAMES].map(approval)
  ].flatMap((v) => ['-c', v]),
  '-'
]

test('without allow-all the command line is localhost only and leaves the skills tools to codex', () => {
  gateway()
  for (const allowAll of [undefined, false]) {
    assert.deepEqual(codexArgs({ ...work, allowAll }), closed(['exec'], ['-s', 'workspace-write', '-C', '/w']))
    assert.deepEqual(codexArgs({ ...work, allowAll, sessionId: 's' }), closed(['exec', 'resume', 's'], ['-c', 'sandbox_mode="workspace-write"']))
  }
})

test('with allow-all the sandbox stays, the network opens and there is no proxy', () => {
  gateway()
  for (const sessionId of [undefined, 's']) {
    const a = codexArgs({ ...work, allowAll: true, sessionId })
    assert.ok(a.includes(sessionId ? 'sandbox_mode="workspace-write"' : 'workspace-write'))
    for (const v of OPEN_NET) assert.equal(a[a.indexOf(v) - 1], '-c', v)
    assert.ok(a.includes('sandbox_workspace_write.network_access=true'))
    assert.equal(a.some((x) => x.includes('network_proxy.enabled=true') || x.includes('allow_local_binding')), false)
    assert.notDeepEqual(OPEN_NET, LOCAL_NET)
  }
})

test('with allow-all codex asks for none of the gateway tools', () => {
  gateway()
  for (const sessionId of [undefined, 's']) {
    const cleared = codexArgs({ ...work, allowAll: true, sessionId }).filter((x) => x.includes('approval_mode'))
    assert.deepEqual(cleared, GATEWAY_TOOL_NAMES.map(approval))
  }
  // every tool the gateway can list: connectors and their discovery, app, browser and skills
  assert.deepEqual(GATEWAY_TOOL_NAMES, [...[...TOOLS, ...APP_TOOLS].map((t) => t.name), ...BROWSER_TOOL_NAMES, ...SKILL_TOOLS.map((t) => t.name)])
  assert.ok(GATEWAY_TOOL_NAMES.includes('list_connectors') && GATEWAY_TOOL_NAMES.includes('call_connector'))
})

test('allow-all opens nothing for read-only and text runs', () => {
  gateway()
  for (const tools of ['readonly', 'none'] as const)
    for (const sessionId of [undefined, 's']) {
      const a = codexArgs({ ...work, tools, sessionId, allowAll: true })
      assert.equal(a.some((x) => x.includes('network') || x.includes('approval_mode')), false)
    }
})

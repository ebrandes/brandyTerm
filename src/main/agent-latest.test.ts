import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLatestChecker, latestSource, withLatest, type LatestDeps } from './agent-latest.ts'
import { agentAction } from '../shared/agent-actions.ts'
import type { AgentInfo } from '../shared/types.ts'

const agents: AgentInfo[] = [
  { id: 'claude', name: 'Claude', installed: true, version: '2.1.332 (Claude Code)', note: '' },
  { id: 'codex', name: 'Codex', installed: true, version: 'codex-cli 0.172.0', note: '' },
  { id: 'antigravity', name: 'Antigravity', installed: true, version: '1.5.18', note: '' }
]

/** what each official source answers */
const bodies = (claude: string, codex: string, agy: string) => async (url: string): Promise<string> => {
  if (url.startsWith('https://downloads.claude.ai/')) return claude + '\n'
  if (url.startsWith('https://registry.npmjs.org/')) return JSON.stringify({ name: '@openai/codex', version: codex })
  return JSON.stringify({ version: agy, url: 'x', sha512: 'y' })
}

const deps = (fetchText: LatestDeps['fetchText']): LatestDeps => ({
  fetchText, platform: 'darwin', arch: 'arm64', claudeChannel: () => undefined
})

const buttons = (list: AgentInfo[]) => list.map((a) => agentAction(a)?.label ?? null)

test('each agent asks its official source', () => {
  const url = (id: AgentInfo['id'], platform = 'darwin', arch = 'arm64', channel?: string) =>
    latestSource(id, { platform, arch, claudeChannel: () => channel })?.url
  const AGY = 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/'
  assert.equal(url('claude'), 'https://downloads.claude.ai/claude-code-releases/latest')
  assert.equal(url('claude', 'darwin', 'arm64', 'stable'), 'https://downloads.claude.ai/claude-code-releases/stable')
  assert.equal(url('codex'), 'https://registry.npmjs.org/@openai/codex/latest')
  assert.equal(url('antigravity'), AGY + 'darwin_arm64.json')
  assert.equal(url('antigravity', 'darwin', 'x64'), AGY + 'darwin_amd64.json')
  assert.equal(url('antigravity', 'win32', 'x64'), AGY + 'windows_amd64.json')
  assert.equal(url('antigravity', 'linux', 'arm64'), AGY + 'linux_arm64.json')
  assert.equal(url('antigravity', 'freebsd', 'x64'), undefined)
  assert.equal(url('antigravity', 'darwin', 'ia32'), undefined)
})

test('same versions published: no agent shows Atualizar', async () => {
  const checker = createLatestChecker(deps(bodies('2.1.332', '0.172.0', '1.5.18')))
  const list = withLatest(agents, await checker.check())
  assert.deepEqual(buttons(list), [null, null, null])
})

test('only the agent with a newer version shows Atualizar', async () => {
  const checker = createLatestChecker(deps(bodies('2.1.332', '0.173.0', '1.5.18')))
  assert.deepEqual(buttons(withLatest(agents, await checker.check())), [null, 'Atualizar', null])
})

test('offline or unreadable answers hide Atualizar, also after a good check', async () => {
  let answer = bodies('3.0.0', '1.0.0', '2.0.0')
  const checker = createLatestChecker(deps((url) => answer(url)))
  const first = withLatest(agents, await checker.check())
  assert.deepEqual(buttons(first), ['Atualizar', 'Atualizar', 'Atualizar'])
  answer = async () => { throw new Error('offline') }
  const offline = await checker.check()
  assert.deepEqual(offline, {})
  assert.deepEqual(buttons(withLatest(first, offline)), [null, null, null])
  answer = async () => '<html>captive portal</html>'
  assert.deepEqual(await checker.check(), {})
})

test('one failing source does not hide the others, and failures are reported', async () => {
  const good = bodies('3.0.0', '1.0.0', '2.0.0')
  const failed: string[] = []
  const checker = createLatestChecker({
    ...deps(async (url) => (url.includes('npmjs') ? Promise.reject(new Error('503')) : good(url))),
    onError: (id) => failed.push(id)
  })
  assert.deepEqual(await checker.check(), { claude: '3.0.0', antigravity: '2.0.0' })
  assert.deepEqual(failed, ['codex'])
})

test('checks asked while one runs share it; reading the result asks nothing', async () => {
  let calls = 0
  const good = bodies('3.0.0', '1.0.0', '2.0.0')
  const checker = createLatestChecker(deps((url) => (calls++, good(url))))
  const [a, b] = await Promise.all([checker.check(), checker.check()])
  assert.equal(a, b)
  withLatest(agents, a)
  withLatest(agents, a)
  assert.equal(calls, 3)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agentAction, agentCommand, type AgentActionKind } from './agent-actions.ts'
import { agentStatus } from '../renderer/src/side-summary.ts'

test('a ready but old agent says so', () => {
  assert.equal(agentStatus({ installed: true, outdated: true }), 'desatualizado')
  assert.equal(agentStatus({ installed: true }), 'pronto')
})

test('agent not found offers install', () => {
  assert.deepEqual(agentAction({ installed: false }), { kind: 'install', label: 'Instalar', primary: true })
  assert.equal(agentAction({ installed: false, found: false })?.kind, 'install')
})

test('found without login offers configure, even with a newer version out', () => {
  assert.equal(agentAction({ installed: false, found: true, loggedIn: false, version: '1.0.0', latest: '2.0.0' })?.kind, 'configure')
})

test('no newer published version: no Atualizar', () => {
  for (const latest of [undefined, '2.1.332', '2.1.326', 'garbage'])
    assert.equal(agentAction({ installed: true, version: '2.1.332 (Claude Code)', latest }), null, String(latest))
  assert.equal(agentAction({ installed: true, latest: '9.0.0' }), null, 'unknown installed version')
  assert.equal(agentAction({ installed: true, outdated: true, version: 'codex-cli 0.100.0' }), null)
  assert.equal(agentAction({ installed: false, found: true, loggedIn: true, version: '1.5.18', latest: '1.5.18' }), null)
})

test('a newer published version offers Atualizar, with both versions in the hint', () => {
  assert.deepEqual(agentAction({ installed: true, version: 'codex-cli 0.172.0', latest: '0.173.0' }), {
    kind: 'update', label: 'Atualizar', primary: false, hint: 'Versão atual 0.172.0 → nova 0.173.0'
  })
  assert.equal(agentAction({ installed: true, outdated: true, version: 'codex-cli 0.100.0', latest: '0.173.0' })?.primary, true)
  assert.equal(agentAction({ installed: false, found: true, loggedIn: true, version: '1.5.18', latest: '1.6.0' })?.primary, true)
})

test('versions compare semantically, not as text', () => {
  const offers = (version: string, latest: string) => !!agentAction({ installed: true, version, latest })
  assert.equal(offers('2.1.99 (Claude Code)', '2.1.332'), true)
  assert.equal(offers('2.1.332 (Claude Code)', '2.1.99'), false)
  assert.equal(offers('codex-cli 0.173.0-alpha.2', '0.173.0'), true)
  assert.equal(offers('codex-cli 0.173.0', '0.173.0-alpha.2'), false)
})

test('the table is fixed per agent, kind and platform', () => {
  const show = (a: string, k: AgentActionKind, p = 'darwin') => agentCommand(a, k, p)?.display
  assert.equal(show('claude', 'install'), 'npm install -g @anthropic-ai/claude-code@latest')
  assert.equal(show('codex', 'install'), 'npm install -g @openai/codex')
  assert.equal(show('claude', 'update'), 'claude update')
  assert.equal(show('codex', 'update'), 'codex update')
  assert.equal(show('antigravity', 'update'), 'agy update')
  assert.equal(show('antigravity', 'configure'), 'agy')
  assert.equal(show('antigravity', 'install'), 'set -o pipefail; curl -fsSL https://antigravity.google/cli/install.sh | bash')
  assert.equal(show('antigravity', 'install', 'win32'), 'irm https://antigravity.google/cli/install.ps1 | iex')
})

test('what is shown is what runs', () => {
  for (const platform of ['darwin', 'win32'])
    for (const agent of ['claude', 'codex', 'antigravity'])
      for (const kind of ['install', 'update'] as const) {
        const c = agentCommand(agent, kind, platform)!
        const argv = [c.program, ...c.args]
        assert.ok(argv.join(' ') === c.display || argv.at(-1) === c.display, `${agent} ${kind} ${platform}`)
      }
})

test('configure never runs and unknown names give nothing', () => {
  assert.equal(agentCommand('antigravity', 'configure', 'darwin')!.runnable, false)
  assert.equal(agentCommand('claude', 'configure', 'darwin'), null)
  assert.equal(agentCommand('rm -rf', 'install', 'darwin'), null)
  assert.equal(agentCommand('__proto__', 'install', 'darwin'), null)
  assert.equal(agentCommand('claude', 'toString' as AgentActionKind, 'darwin'), null)
})

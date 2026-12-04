import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, presetById } from './presets.ts'

test('presets are well formed', () => {
  assert.equal(new Set(PRESETS.map(p => p.id)).size, PRESETS.length)
  for (const p of PRESETS) {
    if (p.transport === 'http') assert.ok(p.url?.startsWith('https://'), p.id)
    else assert.ok(p.command, p.id)
  }
  const r = presetById('railway')
  assert.equal(r?.auth.kind, 'cli')
  assert.equal(r?.command, 'railway')
  assert.equal(presetById('nope'), undefined)
})

test('fal.ai preset points to the official MCP relay with OAuth, no key stored', () => {
  const f = presetById('fal')
  assert.equal(f?.transport, 'http')
  assert.equal(f?.url, 'https://mcp.fal.ai/mcp-relay')
  assert.equal(f?.auth.kind, 'oauth')
})

test('the catalog ships the usual stack, each from its vendor\'s official MCP server', () => {
  const want: Record<string, { url?: string; command?: string; auth: string }> = {
    railway: { command: 'railway', auth: 'cli' },
    cloudflare: { url: 'https://mcp.cloudflare.com/mcp', auth: 'oauth' },
    gcloud: { command: 'npx', auth: 'cli' },
    fal: { url: 'https://mcp.fal.ai/mcp-relay', auth: 'oauth' },
    supabase: { url: 'https://mcp.supabase.com/mcp', auth: 'oauth' },
    github: { url: 'https://api.githubcopilot.com/mcp/', auth: 'token' },
    stripe: { url: 'https://mcp.stripe.com', auth: 'oauth' },
    resend: { url: 'https://mcp.resend.com/mcp', auth: 'oauth' },
    notion: { url: 'https://mcp.notion.com/mcp', auth: 'oauth' },
    context7: { url: 'https://mcp.context7.com/mcp/oauth', auth: 'oauth' },
  }
  for (const [id, w] of Object.entries(want)) {
    const p = presetById(id)
    assert.ok(p, id)
    assert.equal(p.auth.kind, w.auth, id)
    if (w.url) assert.equal(p.url, w.url, id)
    if (w.command) assert.equal(p.command, w.command, id)
  }
})

test('Google Cloud runs the official gcloud MCP package and logs in through the gcloud CLI', () => {
  const g = presetById('gcloud')
  assert.deepEqual(g?.args, ['-y', '@google-cloud/gcloud-mcp'])
  assert.deepEqual(g?.auth, { kind: 'cli', command: ['gcloud', 'auth', 'login'], check: ['gcloud', 'auth', 'print-access-token'] })
})

test('no preset carries a secret: tokens are only typed at Conectar, never shipped', () => {
  for (const p of PRESETS) {
    const text = JSON.stringify(p)
    assert.doesNotMatch(text, /(sk|rk|pk)_(live|test)_|re_[A-Za-z0-9]{8}|ghp_|github_pat_|Bearer [A-Za-z0-9]/, p.id)
    if (p.auth.kind === 'token') for (const f of p.auth.fields) assert.ok('header' in f.use ? f.use.format.includes('{value}') : f.use.env, p.id)
  }
})

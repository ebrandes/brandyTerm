import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { BROWSER_TOOL_NAMES, BROWSER_TOOLS, browserLabel, browserRequest } from './browser-tools.ts'
import { RULES } from '../rpc/channels.ts'

test('no tool reaches logins, passwords, cookies or the browser data', () => {
  for (const name of BROWSER_TOOL_NAMES) assert.doesNotMatch(name, /import|fill|clear|cookie|password|login|eval|script/)
  assert.equal(browserRequest('browser_import', {}), null)
})

test('every tool has a closed schema and the ones returning page content say it is untrusted', () => {
  for (const t of BROWSER_TOOLS) {
    assert.equal(t.inputSchema.additionalProperties, false)
    for (const r of t.inputSchema.required) assert.ok(r in t.inputSchema.properties, `${t.name}.${r}`)
  }
  for (const name of ['browser_open', 'browser_read', 'browser_screenshot', 'browser_console', 'browser_network']) {
    assert.match(BROWSER_TOOLS.find((t) => t.name === name)!.description, /untrusted/)
  }
})

test('the activity line says what happens and leaves typed text out', () => {
  assert.equal(browserLabel('browser_open', { url: 'https://example.com' }), 'Navegador: abrir https://example.com')
  assert.equal(browserLabel('browser_click', { text: 'More information' }), 'Navegador: clicar More information')
  assert.doesNotMatch(browserLabel('browser_type', { selector: '#q', text: 'segredo' }), /segredo/)
})

test('Antigravity is never given the gateway', () => {
  const dir = new URL('../adapters/', import.meta.url)
  const files = readdirSync(dir).filter((f) => f.startsWith('antigravity') && !f.endsWith('.test.ts'))
  assert.ok(files.length > 0)
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /gatewayFor|gateway-launch|browser-tools|mcp_servers\.brandy/)
})

test('the browser channels of the interface stay closed; only the mirror is open, and only with the browser permission', () => {
  const browser = Object.entries(RULES).filter(([ch]) => ch.startsWith('browser:'))
  assert.ok(browser.some(([ch]) => ch.startsWith('browser:mirror-')))
  for (const [ch, rule] of browser) assert.equal(rule, ch.startsWith('browser:mirror-') ? 'browser' : 'deny', ch)
})

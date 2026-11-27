// The browser tools through the real gateway process and socket.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import { join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { startGatewayServer, type GwHandler } from './gateway-server.ts'
import { BAD_SESSION } from './gateway-protocol.ts'

const script = resolve('src/main/connectors/gateway.ts')
const dir = fs.mkdtempSync(join(os.tmpdir(), 'bgwb-'))
let n = 0
const sockPath = (): string =>
  process.platform === 'win32' ? `\\\\.\\pipe\\bgwb-${process.pid}-${n++}` : join(dir, `s${n++}.sock`)

async function withGateway(handler: GwHandler, run: (c: Client) => Promise<void>, env: Record<string, string> = {}): Promise<void> {
  const srv = await startGatewayServer(sockPath(), handler)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [script],
    env: { NODE_NO_WARNINGS: '1', ELECTRON_RUN_AS_NODE: '1', BRANDY_GATEWAY_SOCKET: srv.path, BRANDY_GATEWAY_TOKEN: srv.issue({ projectId: 'p', threadId: 't' }), ...env }
  }))
  try { await run(client) } finally { await client.close(); await srv.close() }
}

type Content = { type: string; text?: string; data?: string; mimeType?: string }
const content = (r: unknown): Content[] => (r as { content: Content[] }).content

test('a wrong or empty token is refused before the browser is touched', async () => {
  let reached = 0
  for (const token of ['x'.repeat(48), '']) {
    await withGateway(async () => ++reached, async (c) => {
      const r = await c.callTool({ name: 'browser_open', arguments: { url: 'https://example.com' } })
      assert.equal(r.isError, true)
      assert.equal(content(r)[0].text, BAD_SESSION)
    }, { BRANDY_GATEWAY_TOKEN: token })
  }
  assert.equal(reached, 0)
})

test('a request written straight to the socket without a token is refused', async () => {
  let reached = 0
  const srv = await startGatewayServer(sockPath(), async () => ++reached)
  const reply = await new Promise<string>((done) => {
    const s = net.connect(srv.path, () => s.write(JSON.stringify({ id: 1, op: 'browser', tool: 'browser_tabs' }) + '\n'))
    s.once('data', (d) => { s.destroy(); done(String(d)) })
  })
  await srv.close()
  assert.equal(JSON.parse(reply).error, BAD_SESSION)
  assert.equal(reached, 0)
})

test('only the owner can open the socket, and it is not a TCP port', { skip: process.platform === 'win32' }, async () => {
  const srv = await startGatewayServer(sockPath(), async () => null)
  const stat = fs.statSync(srv.path)
  assert.equal(stat.isSocket(), true)
  assert.equal(stat.mode & 0o777, 0o600)
  await srv.close()
})

test('a browser call reaches main as op browser, bound to the token thread', async () => {
  const seen: unknown[] = []
  await withGateway(async (ref, req) => { seen.push([ref, req.op, req.tool, req.args]); return { tab: 1 } }, async (c) => {
    const r = await c.callTool({ name: 'browser_click', arguments: { text: 'More', threadId: 'other' } })
    assert.deepEqual(JSON.parse(content(r)[0].text!), { tab: 1 })
  })
  assert.deepEqual(seen, [[{ projectId: 'p', threadId: 't' }, 'browser', 'browser_click', { text: 'More', threadId: 'other' }]])
})

test('a screenshot reaches the agent as an image read from the file', async () => {
  const image = join(dir, 'shot.jpg')
  // bigger than one socket line could carry
  const bytes = Buffer.alloc(1_500_000, 7)
  fs.writeFileSync(image, bytes)
  await withGateway(async () => ({ image, width: 800, height: 600, url: 'https://example.com/' }), async (c) => {
    const [picture, note] = content(await c.callTool({ name: 'browser_screenshot', arguments: {} }))
    assert.equal(picture.type, 'image')
    assert.equal(picture.mimeType, 'image/jpeg')
    assert.equal(Buffer.from(picture.data!, 'base64').equals(bytes), true)
    assert.deepEqual(JSON.parse(note.text!), { width: 800, height: 600, url: 'https://example.com/', file: image })
  })
})

test('the tools that stay with the user do not exist for a thread', async () => {
  let reached = 0
  await withGateway(async () => ++reached, async (c) => {
    for (const name of ['browser_import', 'browser_fill', 'browser_clear', 'browser_cookies']) {
      assert.equal((await c.callTool({ name, arguments: {} })).isError, true)
    }
  })
  assert.equal(reached, 0)
})

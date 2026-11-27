// Per-thread stdio MCP server. Runs as plain Node (ELECTRON_RUN_AS_NODE): imports nothing from
// electron. Every tool call is proxied over one local socket to the main process.
import net from 'node:net'
import { readFileSync } from 'node:fs'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { BROWSER_TOOLS, browserRequest } from './browser-tools.ts'
import { readGatewayToken } from './gateway-token.ts'
import { APP_TOOLS, CALL_CANCELLED, LineReader, MAX_REPLY, NOT_RESPONDING, SKILL_TOOLS, TOOLS, type GwRequest, type GwResponse } from './gateway-protocol.ts'

type Pending = { resolve(r: GwResponse): void; reject(e: Error): void }

/** One socket and the requests that went out on it; its close fails only those. */
class Conn {
  sock: net.Socket
  pending = new Map<number, Pending>()
  constructor(sock: net.Socket, onClose: () => void) {
    this.sock = sock
    const lines = new LineReader()
    sock.on('data', (chunk: Buffer) => {
      const ok = lines.feed(chunk, line => {
        try {
          const res = JSON.parse(line) as GwResponse
          const p = this.pending.get(res.id)
          if (p) { this.pending.delete(res.id); p.resolve(res) }
        } catch { /* ignore a garbled line */ }
      })
      if (!ok) sock.destroy()
    })
    sock.on('close', () => {
      onClose()
      for (const [id, p] of this.pending) { this.pending.delete(id); p.reject(new Error(NOT_RESPONDING)) }
    })
  }
}

class Link {
  private conn: Conn | null = null
  private connecting: Promise<Conn> | null = null
  private next = 1
  private path: string
  private token: string
  constructor(path: string, token: string) { this.path = path; this.token = token }

  private open(): Promise<Conn> {
    return new Promise((resolve, reject) => {
      const s = net.connect(this.path)
      s.once('connect', () => {
        s.off('error', reject)
        s.on('error', () => {})
        const c: Conn = new Conn(s, () => { if (this.conn === c) this.conn = null })
        resolve(c)
      })
      s.once('error', reject)
    })
  }

  private async ensure(): Promise<Conn> {
    if (this.conn && !this.conn.sock.destroyed) return this.conn
    this.connecting ??= this.open().then(c => { this.conn = c; return c }).finally(() => { this.connecting = null })
    try { return await this.connecting } catch { throw new Error(NOT_RESPONDING) }
  }

  /** One request to main. When the agent cancels it (`signal`), main is told to drop it and this rejects at once. */
  async request(part: Omit<GwRequest, 'id' | 'token'>, signal?: AbortSignal): Promise<GwResponse> {
    if (signal?.aborted) throw new Error(CALL_CANCELLED)
    const conn = await this.ensure()
    const id = this.next++
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        if (!conn.pending.delete(id)) return
        if (!conn.sock.destroyed) conn.sock.write(JSON.stringify({ id, token: this.token, op: 'cancel' }) + '\n')
        reject(new Error(CALL_CANCELLED))
      }
      const off = () => signal?.removeEventListener('abort', onAbort)
      conn.pending.set(id, { resolve: r => { off(); resolve(r) }, reject: e => { off(); reject(e) } })
      signal?.addEventListener('abort', onAbort, { once: true })
      conn.sock.write(JSON.stringify({ ...part, id, token: this.token }) + '\n', e => {
        if (e && conn.pending.delete(id)) { off(); reject(new Error(NOT_RESPONDING)) }
      })
    })
  }
}

/** backstop only: main already sent the text capped and encoded once */
function clip(text: string): string {
  return text.length <= MAX_REPLY ? text : text.slice(0, MAX_REPLY) + '\n[resultado truncado]'
}

function reply(text: string, isError = false) {
  return { content: [{ type: 'text' as const, text: clip(text) }], ...(isError ? { isError: true } : {}) }
}

/** main answers a screenshot with a file (an image would not fit on one socket line): the agent gets the picture */
function imageReply(result: string) {
  const { image, ...rest } = JSON.parse(result) as { image: string }
  return {
    content: [
      { type: 'image' as const, data: readFileSync(image).toString('base64'), mimeType: 'image/jpeg' },
      { type: 'text' as const, text: clip(JSON.stringify({ ...rest, file: image })) }
    ]
  }
}

/** a /skill-* thread: main gave this gateway the skills tools too */
const skills = process.env.BRANDY_GATEWAY_SKILLS === '1'
const SKILL_NAMES = new Set(SKILL_TOOLS.map(t => t.name))
const APP_NAMES = new Set(APP_TOOLS.map(t => t.name))
const BASE_TOOLS = [...TOOLS, ...APP_TOOLS, ...BROWSER_TOOLS]

function toRequest(tool: string, a: Record<string, unknown>): Omit<GwRequest, 'id' | 'token'> | null {
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
  if (tool === 'list_connectors') return { op: 'list' }
  if (tool === 'connector_tools') return { op: 'tools', name: str(a.name) }
  if (tool === 'call_connector') return { op: 'call', name: str(a.name), tool: str(a.tool), args: a.args }
  if (APP_NAMES.has(tool)) return { op: 'app', tool, args: a }
  if (skills && SKILL_NAMES.has(tool)) return { op: 'skills', tool, args: a }
  return browserRequest(tool, a)
}

async function main(): Promise<void> {
  const link = new Link(process.env.BRANDY_GATEWAY_SOCKET ?? '', readGatewayToken(process.env))
  const server = new Server({ name: 'brandy-gateway', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: skills ? [...BASE_TOOLS, ...SKILL_TOOLS] : BASE_TOOLS }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    const req = toRequest(params.name, (params.arguments ?? {}) as Record<string, unknown>)
    if (!req) return reply(`Ferramenta desconhecida: ${params.name}`, true)
    try {
      // the agent's notifications/cancelled (or its tool timeout) aborts extra.signal
      const res = await link.request(req, extra.signal)
      if (!res.ok) return reply(res.error, true)
      const result = typeof res.result === 'string' ? res.result : (JSON.stringify(res.result) ?? 'null')
      return params.name === 'browser_screenshot' ? imageReply(result) : reply(result)
    } catch (e) {
      return reply(e instanceof Error ? e.message : String(e), true)
    }
  })
  process.stdin.on('close', () => process.exit(0))
  await server.connect(new StdioServerTransport())
}

void main()

// Console messages and requests of the tabs the threads use, kept in a short list per tab.
// Only method, address, status and type of a request: never headers, cookies or bodies.
import type { WebContents } from 'electron'
import { describeTab } from './agent-tabs.ts'
import type { Args, Live } from './agent-types.ts'
import { acquire } from './debugger-hub.ts'

const KEEP = 200
const clip = (v: unknown, n: number): string => String(v ?? '').slice(0, n)

export interface RequestLine { method: string; url: string; status?: number; type?: string; error?: string }

interface Log {
  console: string[]
  network: RequestLine[]
  /** requests still without an answer, by id */
  pending: Map<string, RequestLine>
}

const logs = new WeakMap<WebContents, Log>()

function push<T>(list: T[], item: T): void {
  list.push(item)
  if (list.length > KEEP) list.shift()
}

interface RemoteValue { type?: string; value?: unknown; description?: string }
const shown = (v: RemoteValue): string =>
  v.value !== undefined ? (typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value)) : v.description ?? v.type ?? ''

/* eslint-disable @typescript-eslint/no-explicit-any */
export function record(log: Log, method: string, p: any): void {
  if (method === 'Runtime.consoleAPICalled') {
    push(log.console, clip(`${p.type}: ${(p.args ?? []).map(shown).join(' ')}`, 500))
  } else if (method === 'Runtime.exceptionThrown') {
    const d = p.exceptionDetails ?? {}
    push(log.console, clip(`exception: ${d.exception?.description ?? d.text ?? ''}`, 500))
  } else if (method === 'Network.requestWillBeSent') {
    const url = String(p.request?.url ?? '')
    // data: addresses carry the content itself
    if (!/^https?:/i.test(url)) return
    log.pending.set(p.requestId, { method: clip(p.request.method, 10), url: clip(url, 300) })
    if (log.pending.size > KEEP) log.pending.delete(log.pending.keys().next().value as string)
  } else if (method === 'Network.responseReceived') {
    const line = log.pending.get(p.requestId)
    if (!line) return
    log.pending.delete(p.requestId)
    push(log.network, { ...line, status: p.response?.status, type: p.type })
  } else if (method === 'Network.loadingFailed') {
    const line = log.pending.get(p.requestId)
    if (!line) return
    log.pending.delete(p.requestId)
    push(log.network, { ...line, type: p.type, error: clip(p.errorText, 120) })
  }
}

/** starts listening on the tab (once) and keeps the protocol's domains on */
export async function watchPage(wc: WebContents): Promise<void> {
  if (!logs.has(wc)) {
    const log: Log = { console: [], network: [], pending: new Map() }
    logs.set(wc, log)
    wc.debugger.on('message', (_e: unknown, method: string, params: unknown) => record(log, method, params))
  }
  await acquire(wc, 'agent', [['Runtime.enable', {}], ['Network.enable', {}]])
}

export function readConsole({ tab, wc }: Live, args: Args): unknown {
  const log = logs.get(wc)
  const messages = [...(log?.console ?? [])]
  if (args.clear === true && log) log.console.length = 0
  return { ...describeTab(tab), messages }
}

export function readNetwork({ tab, wc }: Live, args: Args): unknown {
  const log = logs.get(wc)
  const filter = typeof args.filter === 'string' ? args.filter : ''
  const requests = (log?.network ?? []).filter((r) => r.url.includes(filter))
  if (args.clear === true && log) log.network.length = 0
  return { ...describeTab(tab), requests }
}

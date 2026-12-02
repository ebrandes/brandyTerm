// brandy-remote://<token>/<path>: files of another machine, read from it chunk by chunk as the window asks.
// The token stands for one machine and one allowed folder, so each folder is its own origin. No Electron here.
import { randomBytes } from 'node:crypto'
import { VIEW_CHUNK, type ViewChunk, type ViewRoot, type ViewStat } from '../shared/remote/view.ts'
import { parseRange } from './artifact-media.ts'

export const VIEW_PROTOCOL = 'brandy-remote'

export const VIEW_SCHEME = {
  scheme: VIEW_PROTOCOL,
  // corsEnabled: a sandboxed page has no origin of its own, so its module scripts, fetches and textures go through CORS
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
}

/** reads in flight per folder: the connection is shared with everything else the two machines say */
const MAX_PARALLEL = 4
const STAT_TTL = 3000

export interface ViewTarget { machineId: string; root: ViewRoot }

interface Session {
  target: ViewTarget
  stats: Map<string, { at: number; stat: Promise<ViewStat> }>
  run: <T>(task: () => Promise<T>) => Promise<T>
}

function limiter(max: number): Session['run'] {
  let active = 0
  const waiting: (() => void)[] = []
  return async (task) => {
    if (active < max) active++
    else await new Promise<void>(next => waiting.push(next))
    try {
      return await task()
    } finally {
      // the slot goes straight to the next in line, so nothing can slip in between
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}

export function createViewSessions(random: () => string = () => randomBytes(16).toString('hex')) {
  const byToken = new Map<string, Session>()
  const byTarget = new Map<string, string>()
  return {
    /** the base URL of that folder of that machine; the same one for as long as the app runs */
    open(target: ViewTarget): string {
      const key = JSON.stringify([target.machineId, target.root])
      let token = byTarget.get(key)
      if (!token) {
        token = random()
        byTarget.set(key, token)
        byToken.set(token, { target, stats: new Map(), run: limiter(MAX_PARALLEL) })
      }
      return `${VIEW_PROTOCOL}://${token}/`
    },
    get: (token: string): Session | undefined => byToken.get(token)
  }
}

/** A frame showing a file of another machine stays on its own origin: it cannot leave for the internet, another folder or the app. */
export function leavesViewOrigin(from: string, to: string): boolean {
  if (!from.startsWith(`${VIEW_PROTOCOL}:`)) return false
  try {
    const a = new URL(from)
    const b = new URL(to)
    return a.protocol !== b.protocol || a.host !== b.host
  } catch {
    return true
  }
}

export interface ServeDeps {
  sessions: ReturnType<typeof createViewSessions>
  /** a call to that machine over its encrypted connection */
  call: (machineId: string, channel: string, arg: unknown) => Promise<unknown>
  now?: () => number
}

/** A page reads only its own folder and reaches nothing else: no internet, no app, no navigation or forms. */
function pageCsp(origin: string): string {
  return [
    "default-src 'none'",
    `script-src ${origin} 'unsafe-inline' 'wasm-unsafe-eval'`,
    `style-src ${origin} 'unsafe-inline'`,
    `img-src ${origin} data: blob:`,
    `media-src ${origin} blob:`,
    `font-src ${origin} data:`,
    `connect-src ${origin}`,
    `worker-src ${origin} blob:`,
    "base-uri 'none'",
    "form-action 'none'",
    'sandbox allow-scripts'
  ].join('; ')
}

/** [token, relative path]; null when the URL names anything but plain components below the folder. */
export function parseViewUrl(url: string): [string, string] | null {
  try {
    const u = new URL(url)
    if (u.protocol !== `${VIEW_PROTOCOL}:`) return null
    const parts = u.pathname.slice(1).split('/').map(decodeURIComponent)
    if (parts.some(p => !p || p === '.' || p === '..' || /[\\/\0]/.test(p))) return null
    return [u.hostname, parts.join('/')]
  } catch {
    return null
  }
}

const textual = (mime: string): boolean => mime.startsWith('text/') || mime === 'image/svg+xml' || mime === 'application/json'

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e))

function failure(status: number, text: string): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' } })
}

const statusOf = (text: string): number =>
  /não encontrado/.test(text) ? 404 : /offline|Tempo esgotado|desconhecida|[Cc]onexão/.test(text) ? 502 : 403

export async function serve(request: Request, deps: ServeDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return failure(405, 'Método não permitido')
  const parsed = parseViewUrl(request.url)
  const session = parsed && deps.sessions.get(parsed[0])
  if (!parsed || !session) return failure(404, 'Arquivo não encontrado')
  const [token, rel] = parsed
  const { machineId, root } = session.target
  const now = deps.now ?? Date.now

  let stat: ViewStat
  try {
    let cached = session.stats.get(rel)
    if (!cached || now() - cached.at > STAT_TTL) {
      // a player asks for many ranges of one file: one question to the other machine answers them
      cached = { at: now(), stat: session.run(() => deps.call(machineId, 'view:stat', { root, rel }) as Promise<ViewStat>) }
      session.stats.set(rel, cached)
    }
    stat = await cached.stat
  } catch (e) {
    session.stats.delete(rel)
    return failure(statusOf(message(e)), message(e))
  }

  const { size, mime } = stat
  const headers: Record<string, string> = {
    'Content-Type': textual(mime) ? `${mime}; charset=utf-8` : mime,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': pageCsp(`${VIEW_PROTOCOL}://${token}`)
  }
  const range = parseRange(request.headers.get('range'), size)
  if (range === 'invalid') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
  const start = range ? range.start : 0
  const end = range ? range.end : size - 1
  headers['Content-Length'] = String(end - start + 1)
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const status = range ? 206 : 200
  if (request.method === 'HEAD' || end < start) return new Response(null, { status, headers })

  let at = start
  let stopped = false
  // nothing is read ahead: a chunk is asked for only when the window wants it, and none after it gives up
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const len = Math.min(VIEW_CHUNK, end - at + 1)
      try {
        const chunk = await session.run(async () =>
          stopped ? null : await deps.call(machineId, 'view:read', { root, rel, start: at, len }) as ViewChunk)
        if (stopped || !chunk) return
        const data = chunk.data
        if (!(data instanceof Uint8Array) || !data.length || data.length > len || chunk.size !== size) {
          throw new Error('O arquivo mudou durante a leitura; abra de novo')
        }
        controller.enqueue(data)
        at += data.length
        if (at > end) controller.close()
      } catch (e) {
        session.stats.delete(rel)
        if (!stopped) controller.error(new Error(message(e)))
      }
    },
    cancel() { stopped = true }
  }, { highWaterMark: 0 })
  return new Response(body, { status, headers })
}

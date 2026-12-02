import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createViewSessions, parseViewUrl, serve, VIEW_SCHEME } from './remote-view-protocol.ts'
import { viewAccess } from './remote/view-access.ts'
import { ViewGrants } from './remote/view-grants.ts'
import { VIEW_CHUNK } from '../shared/remote/view.ts'

/** a granted folder served by the real host code, as if over the connection */
function setup(files: Record<string, string | Uint8Array>) {
  const base = mkdtempSync(join(tmpdir(), 'rvp-'))
  const home = join(base, 'home')
  mkdirSync(join(base, 'userdata'))
  mkdirSync(join(home, 'site', 'dist'), { recursive: true })
  writeFileSync(join(home, 'secret.txt'), 'fora')
  for (const [name, data] of Object.entries(files)) writeFileSync(join(home, 'site', name), data)
  const access = viewAccess({ projects: () => [], grants: new ViewGrants(join(base, 'store')), userData: () => join(base, 'userdata'), home: () => home })
  const { grantId } = access.grant('dev', { path: join(home, 'site') })
  const calls: { channel: string; arg: { rel: string; start?: number; len?: number } }[] = []
  let running = 0
  let peak = 0
  const call = async (machineId: string, channel: string, arg: unknown): Promise<unknown> => {
    assert.equal(machineId, 'pc')
    calls.push({ channel, arg: arg as { rel: string } })
    peak = Math.max(peak, ++running)
    try {
      await new Promise(r => setImmediate(r))
      return channel === 'view:stat' ? access.stat('dev', arg) : await access.read('dev', arg)
    } finally { running-- }
  }
  const sessions = createViewSessions()
  const url = sessions.open({ machineId: 'pc', root: { grantId } })
  const get = (path: string, range?: string, method = 'GET') =>
    serve(new Request(url + path, { method, headers: range ? { range } : {} }), { sessions, call })
  const reads = () => calls.filter(c => c.channel === 'view:read').map(c => [c.arg.start, c.arg.len])
  return { url, get, calls, reads, sessions, call, peak: () => peak }
}

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251)
const body = async (r: Response) => new Uint8Array(await r.arrayBuffer())

test('the scheme is privileged enough for video seek and sandboxed module scripts', () => {
  assert.deepEqual(VIEW_SCHEME.privileges, { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true })
})

test('without Range the whole file comes with 200, in chunks that add up', async () => {
  const data = bytes(VIEW_CHUNK * 2 + 10)
  const { get, reads } = setup({ 'v.mp4': data })
  const r = await get('v.mp4')
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-length'), String(data.length))
  assert.equal(r.headers.get('content-type'), 'video/mp4')
  assert.equal(r.headers.get('accept-ranges'), 'bytes')
  assert.deepEqual(Buffer.from(await body(r)), Buffer.from(data))
  assert.deepEqual(reads(), [[0, VIEW_CHUNK], [VIEW_CHUNK, VIEW_CHUNK], [VIEW_CHUNK * 2, 10]])
})

test('Range: first bytes, suffix, open end and beyond the size', async () => {
  const data = bytes(1000)
  const { get, reads } = setup({ 'v.mp4': data })
  const first = await get('v.mp4', 'bytes=0-99')
  assert.equal(first.status, 206)
  assert.equal(first.headers.get('content-range'), 'bytes 0-99/1000')
  assert.deepEqual([...await body(first)], [...data.slice(0, 100)])
  assert.deepEqual(reads(), [[0, 100]])
  const suffix = await get('v.mp4', 'bytes=-100')
  assert.equal(suffix.headers.get('content-range'), 'bytes 900-999/1000')
  assert.deepEqual([...await body(suffix)], [...data.slice(900)])
  const open = await get('v.mp4', 'bytes=990-')
  assert.equal(open.headers.get('content-range'), 'bytes 990-999/1000')
  assert.equal((await body(open)).length, 10)
  const beyond = await get('v.mp4', 'bytes=1000-')
  assert.equal(beyond.status, 416)
  assert.equal(beyond.headers.get('content-range'), 'bytes */1000')
})

test('a seek reads only from where it lands, and nothing before it is asked', async () => {
  const data = bytes(VIEW_CHUNK * 20)
  const { get, reads } = setup({ 'v.mp4': data })
  const from = VIEW_CHUNK * 15 + 7
  const r = await get('v.mp4', `bytes=${from}-`)
  const reader = r.body!.getReader()
  const first = await reader.read()
  assert.deepEqual([...first.value!.slice(0, 5)], [...data.slice(from, from + 5)])
  await reader.cancel()
  await new Promise(done => setTimeout(done, 20))
  // one chunk delivered; giving up stops the reads
  assert.deepEqual(reads(), [[from, VIEW_CHUNK]])
})

test('nothing is read before the body is consumed, and one stat serves many ranges', async () => {
  const { get, calls } = setup({ 'v.mp4': bytes(100) })
  const a = await get('v.mp4', 'bytes=0-9')
  const b = await get('v.mp4', 'bytes=10-19')
  assert.deepEqual(calls.map(c => c.channel), ['view:stat'])
  await body(a); await body(b)
  assert.equal(calls.filter(c => c.channel === 'view:stat').length, 1)
})

test('at most four reads of one folder are in flight', async () => {
  const { get, peak } = setup({ 'v.mp4': bytes(50) })
  const all = await Promise.all(Array.from({ length: 12 }, () => get('v.mp4')))
  await Promise.all(all.map(body))
  assert.ok(peak() <= 4, String(peak()))
})

test('HEAD answers the headers without reading; other methods are refused; an empty file is served empty', async () => {
  const { get, reads } = setup({ 'v.mp4': bytes(5), 'vazio.css': '' })
  const head = await get('v.mp4', undefined, 'HEAD')
  assert.equal(head.headers.get('content-length'), '5')
  assert.equal((await get('v.mp4', undefined, 'POST')).status, 405)
  const empty = await get('vazio.css')
  assert.equal(empty.status, 200)
  assert.equal((await body(empty)).length, 0)
  assert.deepEqual(reads(), [])
})

test('a page and what it loads next to it come from the same folder, with the isolating policy', async () => {
  const { url, get, calls } = setup({ 'index.html': '<script type="module" src="dist/previa.js"></script>ação', 'dist/previa.js': 'export {}' })
  const page = await get('index.html')
  assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8')
  const csp = page.headers.get('content-security-policy')!
  const origin = url.slice(0, -1)
  assert.match(csp, /default-src 'none'/)
  assert.ok(csp.includes(`script-src ${origin} 'unsafe-inline'`))
  assert.ok(csp.includes(`connect-src ${origin};`))
  assert.match(csp, /sandbox allow-scripts$/)
  assert.doesNotMatch(csp, /'self'|https?:|allow-same-origin/)
  assert.match(await page.text(), /ação/)
  // as the browser resolves the page's relative src
  const asset = new URL('dist/previa.js?v=2', url + 'index.html')
  const js = await get(asset.href.slice(url.length))
  assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8')
  assert.equal(js.headers.get('access-control-allow-origin'), '*')
  assert.equal(js.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(await js.text(), 'export {}')
  assert.equal(calls.at(-1)!.arg.rel, 'dist/previa.js')
})

test('traversal in a URL never leaves the folder', async () => {
  const { get, calls, url, sessions, call } = setup({ 'a.txt': 'a' })
  for (const path of ['..%2Fsecret.txt', '..%5Csecret.txt', '%2e%2e%2fsecret.txt', 'dist/..%2F..%2Fsecret.txt', 'a//a.txt', 'a%00.txt', '', 'dist/']) {
    assert.equal((await get(path)).status, 404, path)
  }
  assert.equal(calls.length, 0)
  // dot segments are resolved by URL parsing, which cannot go above the root: what is left is looked up inside
  assert.deepEqual(parseViewUrl(url + '%2e%2e/%2e%2e/secret.txt')?.[1], 'secret.txt')
  assert.equal((await serve(new Request(url + '../../secret.txt'), { sessions, call })).status, 404)
  // an absolute or drive path passes the URL and is refused by the owner machine
  assert.notEqual((await get('C%3A/Windows/win.ini')).status, 200)
})

test('unknown token, missing file, refusal and offline machine each answer with their status', async () => {
  const { get, sessions, call } = setup({ 'a.txt': 'a' })
  assert.equal((await serve(new Request('brandy-remote://0000/a.txt'), { sessions, call })).status, 404)
  assert.equal((await get('nao.png')).status, 404)
  assert.equal((await get('.env')).status, 403)
  const url = sessions.open({ machineId: 'off', root: { grantId: 'g' } })
  const offline = await serve(new Request(url + 'a.txt'), { sessions, call: async () => { throw new Error('pc está offline') } })
  assert.equal(offline.status, 502)
  assert.equal(await offline.text(), 'pc está offline')
})

test('each machine and folder has its own origin, reused while the app runs', () => {
  const s = createViewSessions()
  const a = s.open({ machineId: 'pc', root: { grantId: '1' } })
  assert.equal(s.open({ machineId: 'pc', root: { grantId: '1' } }), a)
  assert.notEqual(s.open({ machineId: 'pc', root: { grantId: '2' } }), a)
  assert.notEqual(s.open({ machineId: 'mac', root: { grantId: '1' } }), a)
  assert.match(a, /^brandy-remote:\/\/[0-9a-f]{32}\/$/)
})

test('a file that changes size mid-read fails the stream instead of mixing versions', async () => {
  const sessions = createViewSessions()
  const url = sessions.open({ machineId: 'pc', root: { projectId: 'p' } })
  const r = await serve(new Request(url + 'v.mp4'), {
    sessions,
    call: async (_m, channel) => channel === 'view:stat' ? { size: 10, mime: 'video/mp4', mtime: 0 } : { data: new Uint8Array(4), size: 12, mime: 'video/mp4' }
  })
  await assert.rejects(r.arrayBuffer(), /mudou/)
})

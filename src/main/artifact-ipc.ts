import { net, protocol, shell } from 'electron'
import { createReadStream, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { mediaType, parseRange } from './artifact-media.ts'
import { isPdf, readArtifact, resolveInside, servedFile, textContentType, wantsThumb } from './artifact-read.ts'
import { MAX_AS_THUMB, thumbnail } from './media-thumb.ts'
import { fileDiff } from './git-diff.ts'
import { previewFile } from './file-preview.ts'
import { registerFileLinksIpc } from './file-links-ipc.ts'
import { safeToOpen } from './open-safety.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'

/**
 * Artifact viewer access to project files. `artifact:read` returns text for the
 * renderer; `brandy-art://p/<projectId>/<relative path>` serves HTML, SVG and images
 * to a sandboxed iframe under a CSP that blocks every script and network request.
 * `brandy-art://m/<projectId>/<threadId>/<id>` serves media a thread cited outside the
 * project (main keeps that list); `brandy-art://f/<token>/…` serves a file the window asked to
 * preview (file-preview.ts); `?thumb` answers with a small preview.
 */

export const ARTIFACT_CSP = "default-src 'none'; img-src brandy-art: data:; style-src 'unsafe-inline'"

type RootOf = (projectId: string) => string | null | undefined

/** privileges of brandy-art://; registered with the other schemes in one call (index.ts) */
// `stream` is what lets <video> and <audio> play from it
export const ARTIFACT_SCHEME = { scheme: 'brandy-art', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }

type CitedOf = (projectId: string, threadId: string, id: string) => string | null

export function registerArtifactIpc(rootOf: RootOf, citedOf: CitedOf): void {
  registerFileLinksIpc(rootOf)
  protocol.handle('brandy-art', async (req) => {
    // checked on every request: a link swapped in later leads nowhere
    const abs = previewFile(req.url) ?? servedFile(req.url, rootOf, citedOf)
    if (!abs) return new Response('not found', { status: 404 })
    const media = mediaType(abs)
    if (media && wantsThumb(req.url)) return thumbResponse(abs, media)
    if (media) return streamMedia(abs, media, req.headers.get('range'))
    // Chromium's PDF viewer does not start under a CSP; the declared type and nosniff keep it a PDF
    if (isPdf(abs)) return streamMedia(abs, 'application/pdf', req.headers.get('range'), false)
    const file = await net.fetch(pathToFileURL(abs).toString())
    const headers = new Headers(file.headers)
    headers.set('Content-Security-Policy', ARTIFACT_CSP)
    headers.set('X-Content-Type-Options', 'nosniff')
    const type = textContentType(abs)
    if (type) headers.set('Content-Type', type)
    return new Response(file.body, { status: file.status, headers })
  })
  registry.add('artifact:read', (a: { projectId: string; path: string }) => {
    const root = rootOf(String(a?.projectId))
    return root ? readArtifact(root, String(a?.path ?? '')) : { kind: 'missing' }
  }, ruleOf('artifact:read'))
  // read-only git diff; the path must stay inside the project's real folder (git-diff.ts)
  registry.add('artifact:diff', (a: { projectId: string; path: string }) => {
    const root = rootOf(String(a?.projectId))
    return root ? fileDiff(root, String(a?.path ?? '')) : { kind: 'invalid' }
  }, ruleOf('artifact:diff'))
  registry.add('artifact:open', (a: { projectId: string; path: string }) => {
    const root = rootOf(String(a?.projectId))
    const abs = root ? resolveInside(root, String(a?.path ?? '')) : null
    if (!abs) return
    // resolveInside already followed the links: this is what the system would run
    if (!safeToOpen(abs, false)) throw new Error('Programas, scripts e tipos desconhecidos não são abertos pelo app.')
    void shell.openPath(abs)
  }, ruleOf('artifact:open'))
}

async function thumbResponse(abs: string, type: string): Promise<Response> {
  try {
    const { png, size } = await thumbnail(abs)
    if (png) return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff' } })
    if (type.startsWith('image/') && size <= MAX_AS_THUMB) return streamMedia(abs, type, null)
    return new Response(null, { status: 415 })
  } catch {
    return new Response('not found', { status: 404 })
  }
}

/** Video/image bytes with Range support, so the player can seek without loading the whole file. */
function streamMedia(abs: string, type: string, range: string | null, locked = true): Response {
  const size = statSync(abs).size
  const span = parseRange(range, size)
  const headers = new Headers({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' })
  if (locked) headers.set('Content-Security-Policy', ARTIFACT_CSP)
  if (span === 'invalid') {
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  const { start, end } = span ?? { start: 0, end: size - 1 }
  headers.set('Content-Length', String(size ? end - start + 1 : 0))
  if (span) headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  const body = size ? (Readable.toWeb(createReadStream(abs, { start, end })) as ReadableStream) : null
  return new Response(body, { status: span ? 206 : 200, headers })
}

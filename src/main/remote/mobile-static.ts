// The only thing HTTP serves: the phone page and its assets, from the built renderer. No app data. No Electron.
import fs from 'node:fs'
import type http from 'node:http'
import { join } from 'node:path'

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', svg: 'image/svg+xml', png: 'image/png',
  webmanifest: 'application/manifest+json'
}

/** ws: because the page also dials the other computers on the network */
export const MOBILE_CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws:; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

/** /m and /assets/<plain name>: no dot segments, no separators inside the name, nothing percent-encoded */
const ASSET = /^\/assets\/([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)$/

export function staticFile(url: string): { path: string; type: string } | null {
  const path = url.split('?')[0]!
  if (path === '/m' || path === '/mobile.html') return { path: 'mobile.html', type: TYPES.html! }
  const name = ASSET.exec(path)?.[1]
  const type = name ? TYPES[name.slice(name.lastIndexOf('.') + 1)] : undefined
  return name && type ? { path: join('assets', name), type } : null
}

/** in development the page is the watch build in out/mobile, once there is one */
export function phoneWebRoot(mainDir: string, dev: boolean): string {
  const watched = join(mainDir, '../mobile')
  return dev && fs.existsSync(join(watched, 'mobile.html')) ? watched : join(mainDir, '../renderer')
}

export type WebRoot = string | (() => string)

export function mobileHandler(webRoot: WebRoot | undefined): http.RequestListener {
  return (req, res) => {
    const root = typeof webRoot === 'function' ? webRoot() : webRoot
    const found = root && req.method === 'GET' ? staticFile(req.url ?? '') : null
    const notFound = (): void => { res.writeHead(404).end() }
    if (!found) return notFound()
    fs.readFile(join(root!, found.path), (err, data) => {
      if (err) return notFound()
      res.writeHead(200, {
        'content-type': found.type, 'content-security-policy': MOBILE_CSP, 'cache-control': 'no-store',
        'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer'
      }).end(data)
    })
  }
}

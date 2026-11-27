import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import { join } from 'node:path'
import { phoneWebRoot, staticFile } from './mobile-static.ts'
import { withHost } from './server-rig.ts'

test('only the phone page and plain asset names are files', () => {
  assert.deepEqual(staticFile('/m'), { path: 'mobile.html', type: 'text/html; charset=utf-8' })
  assert.equal(staticFile('/m?x=1')?.path, 'mobile.html')
  assert.equal(staticFile('/assets/mobile-C9_a-1.js')?.path, join('assets', 'mobile-C9_a-1.js'))
  for (const bad of [
    '/', '/index.html', '/assets/', '/assets/..', '/assets/../mobile.html', '/assets/%2e%2e/index.html',
    '/assets/a/b.js', '/assets/..%2fsecret.js', '/assets/.env', '/assets/a..js', '/assets/a.exe', '/assets/a.map',
    '//etc/passwd', '/m/../index.html', '/assets\\a.js'
  ]) assert.equal(staticFile(bad), null, bad)
})

const get = (port: number, path: string, method = 'GET'): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method }, res => {
      let body = ''
      res.on('data', d => { body += d })
      res.on('end', () => resolve({ status: res.statusCode!, body, headers: res.headers }))
    })
    req.on('error', reject)
    req.end()
  })

test('HTTP serves the page and nothing else, traversal included', async () => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'bt-web-'))
  fs.mkdirSync(join(root, 'assets'))
  fs.writeFileSync(join(root, 'mobile.html'), '<h1>m</h1>')
  fs.writeFileSync(join(root, 'index.html'), 'desktop')
  fs.writeFileSync(join(root, 'assets', 'a.js'), 'js')
  try {
    await withHost(async ({ host }) => {
      const page = await get(host.port(), '/m')
      assert.equal(page.status, 200)
      assert.equal(page.body, '<h1>m</h1>')
      assert.match(String(page.headers['content-security-policy']), /default-src 'self'/)
      assert.equal((await get(host.port(), '/assets/a.js')).body, 'js')
      for (const path of ['/', '/index.html', '/assets/../index.html', '/assets/%2e%2e%2findex.html', '/state', '/api/state:get']) {
        const r = await get(host.port(), path)
        assert.equal(r.status, 404, path)
        assert.equal(r.body, '', path)
      }
      assert.equal((await get(host.port(), '/m', 'POST')).status, 404)
    }, { webRoot: root })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('the install files are served with their types', () => {
  assert.equal(staticFile('/assets/phone.webmanifest')?.type, 'application/manifest+json')
  assert.equal(staticFile('/assets/phone-180.png')?.type, 'image/png')
})

test('development serves the watch build once it exists, otherwise the built renderer', () => {
  const out = fs.mkdtempSync(join(os.tmpdir(), 'bt-out-'))
  const main = join(out, 'main')
  try {
    assert.equal(phoneWebRoot(main, true), join(out, 'renderer'))
    fs.mkdirSync(join(out, 'mobile'))
    fs.writeFileSync(join(out, 'mobile', 'mobile.html'), 'x')
    assert.equal(phoneWebRoot(main, true), join(out, 'mobile'))
    assert.equal(phoneWebRoot(main, false), join(out, 'renderer'))
  } finally {
    fs.rmSync(out, { recursive: true, force: true })
  }
})

test('without a built page HTTP answers 404', async () => {
  await withHost(async ({ host }) => {
    assert.equal((await get(host.port(), '/m')).status, 404)
  })
})

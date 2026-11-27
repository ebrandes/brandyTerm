import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CALL_CANCELLED } from '../connectors/gateway-protocol.ts'
import { fakeGateway } from './agent-fake.ts'

type Out = Record<string, unknown>

test('a thread that no longer exists reaches nothing', async () => {
  const g = fakeGateway()
  await assert.rejects(g.call('browser_open', { url: 'https://example.com' }, undefined, 'gone'), /Thread encerrada/)
  assert.equal(g.browser.tabList().length, 0)
  assert.equal(g.reveals(), 0)
})

test('names outside the browser tools are refused', async () => {
  const g = fakeGateway()
  for (const name of ['browser_import', 'browser_fill', 'browser_clear', 'queue_apply']) {
    await assert.rejects(g.call(name), /desconhecida/)
  }
  assert.deepEqual(g.log, [])
})

test('only web addresses load', async () => {
  const g = fakeGateway()
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'chrome://settings', '']) {
    await assert.rejects(g.call('browser_open', { url }), /Endereço não permitido/)
  }
  assert.equal(g.browser.tabList().length, 0)
})

test('open, read, click, wait and screenshot, each saying which tab answered', async () => {
  const g = fakeGateway()
  const opened = (await g.call('browser_open', { url: 'https://example.com' })) as Out
  assert.deepEqual(opened, { tab: 1, url: 'https://example.com/', title: 'Example Domain' })
  assert.equal(g.reveals(), 1)
  // console and requests are on before the first address loads
  assert.ok(g.log.indexOf('Network.enable') >= 0 && g.log.indexOf('Network.enable') < g.log.indexOf('load https://example.com/'))

  g.page['innerText || el.textContent'] = { ok: { text: 'Example Domain', total: 14 } }
  assert.equal(((await g.call('browser_read')) as Out).text, 'Example Domain')

  g.page["scrollIntoView({ block: 'center', inline: 'center'"] = { ok: { x: 10, y: 20, name: 'More information' } }
  const clicked = (await g.call('browser_click', { text: 'More information' })) as Out
  assert.equal(clicked.clicked, 'More information')
  assert.equal(g.log.filter((l) => l === 'Input.dispatchMouseEvent').length, 3)

  assert.equal(((await g.call('browser_wait', { load: true })) as Out).found, true)
  assert.equal(g.reveals(), 1)

  const shot = (await g.call('browser_screenshot')) as Out
  assert.equal(shot.width, 800)
  assert.equal(shot.tab, 1)
  assert.equal(fs.readFileSync(shot.image as string, 'utf8'), 'jpeg-bytes')
  if (process.platform !== 'win32') assert.equal(fs.statSync(shot.image as string).mode & 0o777, 0o600)
})

test('open answers only once the page stopped loading', async () => {
  const g = fakeGateway()
  g.net.settleMs = 300
  const opened = (await g.call('browser_open', { url: 'https://example.com' })) as Out
  assert.equal(opened.loading, undefined)
})

test('typing sends the text to the page and keeps it out of the activity', async () => {
  const g = fakeGateway()
  await g.call('browser_open', { url: 'https://example.com' })
  g.page['Nenhum campo em foco'] = { ok: true }
  await g.call('browser_type', { selector: '#q', text: 'segredo', submit: true })
  assert.ok(g.log.includes('Input.insertText'))
  assert.equal(g.log.filter((l) => l === 'Input.dispatchKeyEvent').length, 2)
  assert.equal(g.redraws.flat().some((s) => s.includes('segredo')), false)
})

test('each call shows in the chat and closes, also when it fails', async () => {
  const g = fakeGateway()
  await assert.rejects(g.call('browser_read'), /Nenhuma página aberta/)
  assert.equal(g.redraws.length, 2)
  assert.ok(g.redraws[0].some((s) => s.includes('Navegador: ler')), JSON.stringify(g.redraws))
  await g.call('browser_open', { url: 'https://example.com' })
  assert.ok(g.thread.steps.some((s) => s.includes('Navegador: abrir https://example.com')))
  assert.equal(g.redraws.length, 4)
})

test('a tab is only closed when the call names it', async () => {
  const g = fakeGateway()
  await g.call('browser_open', { url: 'https://example.com' })
  await g.call('browser_open', { url: 'https://example.org', new_tab: true })
  await assert.rejects(g.call('browser_close_tab'), /Informe a aba/)
  await assert.rejects(g.call('browser_activate', { tab: 99 }), /Aba não encontrada/)
  const left = (await g.call('browser_close_tab', { tab: 2 })) as { tabs: Out[] }
  assert.deepEqual(left.tabs.map((t) => t.tab), [1])
})

test('a cancelled call does nothing, and a long wait stops when cancelled', async () => {
  const g = fakeGateway()
  const gone = new AbortController()
  gone.abort()
  await assert.rejects(g.call('browser_open', { url: 'https://example.com' }, gone.signal), new RegExp(CALL_CANCELLED))
  assert.equal(g.browser.tabList().length, 0)

  await g.call('browser_open', { url: 'https://example.com' })
  g.page['.some(visible)'] = { ok: false }
  const ctl = new AbortController()
  const waiting = g.call('browser_wait', { selector: '#never', timeout_ms: 60_000 }, ctl.signal)
  setTimeout(() => ctl.abort(), 100)
  await assert.rejects(waiting, new RegExp(CALL_CANCELLED))
})

test('console and requests keep address and status, never headers or bodies', async () => {
  const g = fakeGateway()
  await g.call('browser_open', { url: 'https://example.com' })
  const emit = (method: string, params: object): boolean => g.emitters[0].emit('message', {}, method, params)
  emit('Network.requestWillBeSent', {
    requestId: '1', request: { method: 'POST', url: 'https://example.com/api', headers: { Authorization: 'Bearer TOKEN', Cookie: 'sid=SECRET' }, postData: 'BODY' }
  })
  emit('Network.responseReceived', { requestId: '1', type: 'XHR', response: { status: 200, headers: { 'set-cookie': 'sid=SECRET' } } })
  emit('Runtime.consoleAPICalled', { type: 'log', args: [{ value: 'olá' }] })
  const net = (await g.call('browser_network')) as Out
  assert.deepEqual(net.requests, [{ method: 'POST', url: 'https://example.com/api', status: 200, type: 'XHR' }])
  assert.doesNotMatch(JSON.stringify(net), /TOKEN|SECRET|BODY/)
  assert.deepEqual(((await g.call('browser_console')) as Out).messages, ['log: olá'])
})

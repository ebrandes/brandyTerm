import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEVICE_PRESETS, desktopUserAgent, fitDevice, resolveDevice, toAddress, userAgentFor } from './browser-devices.ts'

test('presets cover the asked devices, with unique ids and phones that touch', () => {
  const labels = DEVICE_PRESETS.map((d) => d.label)
  for (const l of ['iPhone SE', 'iPhone 14', 'iPhone 15 Pro Max', 'Pixel 7', 'iPad Air', 'Galaxy S23', 'Desktop 1280', 'Desktop 1440', 'Desktop 1920']) {
    assert.ok(labels.includes(l), l)
  }
  assert.equal(new Set(DEVICE_PRESETS.map((d) => d.id)).size, DEVICE_PRESETS.length)
  assert.ok(DEVICE_PRESETS.every((d) => d.touch === !d.id.startsWith('desktop')))
})

test('user agents follow the device and never name Electron or the app', () => {
  assert.match(userAgentFor('iphone', 'darwin', '130.0.1.2'), /iPhone/)
  assert.match(userAgentFor('pixel', 'darwin', '130.0.1.2'), /Pixel 7.*Chrome\/130\.0\.0\.0 Mobile/)
  assert.doesNotMatch(userAgentFor('galaxy-tab', 'darwin', '130.0.1.2'), /Mobile/)
  assert.match(desktopUserAgent('win32', '130.0.1.2'), /Windows NT/)
  assert.doesNotMatch(desktopUserAgent('darwin', '130.0.1.2'), /Electron|brandy/i)
})

test('a device is centered and shrunk to fit the stage; without one the page fills it', () => {
  const stage = { x: 100, y: 50, width: 1000, height: 466 }
  assert.deepEqual(fitDevice(stage, null), { bounds: stage, scale: 1 })
  const fit = fitDevice(stage, { width: 430, height: 932 })
  assert.equal(fit.scale, 0.5)
  assert.deepEqual(fit.bounds, { x: 493, y: 50, width: 215, height: 466 })
  assert.equal(fitDevice(stage, { width: 300, height: 400 }).scale, 1)
})

test('free sizes are clamped; a preset keeps its identity when rotated', () => {
  assert.deepEqual([resolveDevice({ id: 'responsive', width: 5, height: 99999 })].map((d) => [d.width, d.height, d.touch]), [[200, 4096, true]])
  const rotated = resolveDevice({ id: 'iphone-14', width: 844, height: 390 })
  assert.deepEqual([rotated.width, rotated.height, rotated.ua, rotated.dpr], [844, 390, 'iphone', 3])
})

test('the address bar opens web pages or searches, never other schemes', () => {
  assert.equal(toAddress('example.com/a'), 'https://example.com/a')
  assert.equal(toAddress('localhost:5173'), 'http://localhost:5173')
  assert.equal(toAddress('http://x.dev'), 'http://x.dev/')
  assert.equal(toAddress('meu.host:8080/x'), 'https://meu.host:8080/x')
  assert.match(toAddress('como usar electron') ?? '', /google\.com\/search\?q=como%20usar/)
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'brandy-attachment://x', '  ']) {
    assert.equal(toAddress(bad), null, bad)
  }
})

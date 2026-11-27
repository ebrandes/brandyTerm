import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEVICE_PRESETS, normalizeChoice, resolveDevice, rotate } from './browser-devices.ts'
import { emulationPlan, identityOf, screenCommand } from './browser-emulation.ts'
import type { BrowserDeviceChoice } from './browser-types.ts'

const CHROME = '130.0.1.2'
const plan = (choice: BrowserDeviceChoice | null, scale = 1) =>
  emulationPlan(choice && resolveDevice(choice), 'darwin', CHROME, scale)
const params = (p: ReturnType<typeof plan>, method: string) =>
  p.commands.find(([m]) => m === method)?.[1] as Record<string, any>
const identity = (choice: BrowserDeviceChoice | null) => identityOf(choice && resolveDevice(choice))
const sizeOf = (id: string): BrowserDeviceChoice => {
  const d = DEVICE_PRESETS.find((x) => x.id === id)!
  return { id, width: d.width, height: d.height }
}

test('every preset sets its viewport, DPR, mobile mode, touch and a matching identity', () => {
  for (const d of DEVICE_PRESETS) {
    const p = plan(sizeOf(d.id), 0.5)
    const screen = params(p, 'Emulation.setDeviceMetricsOverride')
    assert.deepEqual(
      [screen.width, screen.height, screen.screenWidth, screen.screenHeight, screen.deviceScaleFactor, screen.mobile, screen.scale],
      [d.width, d.height, d.width, d.height, d.dpr, d.touch, 0.5], d.id)
    assert.equal(params(p, 'Emulation.setTouchEmulationEnabled').enabled, d.touch, d.id)
    assert.equal(params(p, 'Emulation.setEmitTouchEventsForMouse').enabled, d.touch, d.id)
    const ua = params(p, 'Emulation.setUserAgentOverride')
    assert.equal(ua.userAgent, p.userAgent)
    assert.equal(/Mobile|iPad|SM-X700/.test(p.userAgent), d.touch, d.id)
  }
})

test('phones and tablets name their own platform to scripts', () => {
  const of = (id: string) => params(plan(sizeOf(id)), 'Emulation.setUserAgentOverride')
  assert.deepEqual([of('iphone-14').platform, of('iphone-14').userAgentMetadata.mobile], ['iPhone', true])
  assert.deepEqual([of('ipad-air').platform, of('ipad-air').userAgentMetadata.mobile], ['iPad', false])
  assert.deepEqual([of('pixel-7').platform, of('pixel-7').userAgentMetadata.platform, of('pixel-7').userAgentMetadata.model], ['Linux armv8l', 'Android', 'Pixel 7'])
  assert.equal(of('desktop-1280').platform, undefined)
})

test('the emulation never resizes the native view: zoom only shrinks what is drawn in it', () => {
  const [, screen] = screenCommand(resolveDevice(sizeOf('iphone-14')), 0.92)
  assert.deepEqual([screen.dontSetVisibleSize, screen.scale, screen.width, screen.height], [true, 0.92, 390, 844])
})

test('a free size is a phone-like viewport by default, as in DevTools', () => {
  const p = plan({ id: 'responsive', width: 390, height: 844 })
  const screen = params(p, 'Emulation.setDeviceMetricsOverride')
  assert.deepEqual([screen.width, screen.height, screen.mobile, screen.deviceScaleFactor], [390, 844, true, 0])
  assert.equal(params(p, 'Emulation.setTouchEmulationEnabled').enabled, true)
  assert.match(p.userAgent, /Android.*Chrome\/130\.0\.0\.0 Mobile/)
})

test('a free size may be a desktop window instead', () => {
  const p = plan({ id: 'responsive', width: 1000, height: 700, mobile: false })
  assert.equal(params(p, 'Emulation.setDeviceMetricsOverride').mobile, false)
  assert.equal(params(p, 'Emulation.setTouchEmulationEnabled').enabled, false)
  assert.match(p.userAgent, /Macintosh/)
})

test('rotating swaps the sides and the orientation, keeping the device', () => {
  for (const choice of [sizeOf('iphone-14'), { id: 'responsive', width: 390, height: 844, mobile: false }]) {
    const turned = rotate(choice)
    assert.deepEqual(turned, { ...choice, width: 844, height: 390 })
    assert.deepEqual(rotate(turned), choice)
    assert.equal(plan(turned).userAgent, plan(choice).userAgent)
    const [, a] = screenCommand(resolveDevice(choice), 1)
    const [, b] = screenCommand(resolveDevice(turned), 1)
    assert.deepEqual([(a as any).screenOrientation, (b as any).screenOrientation],
      [{ type: 'portraitPrimary', angle: 0 }, { type: 'landscapePrimary', angle: 90 }])
  }
})

test('back to the desktop leaves no override and restores the browser identity', () => {
  const p = plan(null)
  assert.deepEqual(p.commands, [])
  assert.match(p.userAgent, /Macintosh.*Chrome\/130/)
  assert.doesNotMatch(p.userAgent, /Mobile|Electron/)
})

test('the page reloads only when what the site sees changes', () => {
  const free = { id: 'responsive', width: 390, height: 844 }
  assert.equal(identity(free), identity(rotate(free)))
  assert.notEqual(identity(free), identity({ ...free, mobile: false }))
  assert.notEqual(identity(free), identity(null))
  assert.notEqual(identity({ ...free, mobile: false }), identity(null))
  assert.notEqual(identity(sizeOf('iphone-14')), identity(sizeOf('pixel-7')))
})

test('a choice is stored clamped, with the mobile flag only on free sizes', () => {
  assert.deepEqual(normalizeChoice({ id: 'iphone-14', width: 390, height: 844, mobile: false }), { id: 'iphone-14', width: 390, height: 844 })
  assert.deepEqual(normalizeChoice({ id: 'x', width: 1, height: 9000 }), { id: 'responsive', width: 200, height: 4096, mobile: true })
})

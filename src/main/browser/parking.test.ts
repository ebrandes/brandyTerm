import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Parking } from './parking.ts'

function fakeView(width = 1280, height = 800) {
  let bounds = { x: 0, y: 0, width, height }
  return { getBounds: () => bounds, setBounds: (b: typeof bounds) => { bounds = b } }
}

function setup() {
  const children = new Set<unknown>()
  let onScreen: ReturnType<typeof fakeView> | null = null
  const host = { addChildView: (v: unknown) => { children.add(v) }, removeChildView: (v: unknown) => { children.delete(v) } }
  const parking = new Parking<ReturnType<typeof fakeView>>(() => host, () => onScreen)
  return { parking, children, show: (v: ReturnType<typeof fakeView> | null) => { onScreen = v } }
}

test('a held tab out of sight stays attached with one pixel inside the window', () => {
  const s = setup()
  const view = fakeView()
  s.parking.hold(view)
  assert.ok(s.children.has(view))
  assert.deepEqual(view.getBounds(), { x: -1279, y: 0, width: 1280, height: 800 })
})

test('it leaves the window only when the last holder lets go', () => {
  const s = setup()
  const view = fakeView()
  const first = s.parking.hold(view)
  const second = s.parking.hold(view)
  first()
  first()
  assert.ok(s.children.has(view))
  second()
  assert.equal(s.children.has(view), false)
  assert.equal(view.getBounds().x, 0)
})

test('a tab on screen is left alone, and parked again once hidden', () => {
  const s = setup()
  const view = fakeView(900, 600)
  s.show(view)
  const release = s.parking.hold(view)
  assert.equal(view.getBounds().x, 0)
  assert.equal(s.children.size, 0)
  s.show(null)
  s.parking.sync()
  assert.deepEqual(view.getBounds(), { x: -899, y: 0, width: 900, height: 600 })
  // the panel takes it back: letting go must not pull it off the screen
  s.show(view)
  view.setBounds({ x: 200, y: 50, width: 900, height: 600 })
  s.parking.sync()
  release()
  assert.ok(s.children.has(view))
  assert.equal(view.getBounds().x, 200)
})

test('a closed tab is forgotten and never parked again', () => {
  const s = setup()
  const view = fakeView()
  const release = s.parking.hold(view)
  s.parking.forget(view)
  s.parking.sync()
  release()
  assert.equal(s.children.size, 0)
})

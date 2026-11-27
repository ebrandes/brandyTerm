import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tapInput } from './mirror-gestures.ts'
import { FITTED, MAX_SCALE, clampView, pinchView, zoomAt } from './mirror-zoom.ts'

const stage = { width: 400, height: 600 }
const picture = { width: 400, height: 300 }

test('fitted, the picture stays at the start', () => {
  assert.deepEqual(clampView({ scale: 1, x: -50, y: 80 }, stage, picture), FITTED)
})

test('the scale stays between fitted and the maximum', () => {
  assert.equal(clampView({ scale: 0.3, x: 0, y: 0 }, stage, picture).scale, 1)
  assert.equal(clampView({ scale: 99, x: 0, y: 0 }, stage, picture).scale, MAX_SCALE)
})

test('zoomed, it cannot be dragged past its edges', () => {
  assert.deepEqual(clampView({ scale: 3, x: 40, y: -5000 }, stage, picture), { scale: 3, x: 0, y: -300 })
  assert.deepEqual(clampView({ scale: 3, x: -5000, y: 40 }, stage, picture), { scale: 3, x: -800, y: 0 })
})

test('zooming keeps the chosen spot under the same place', () => {
  const spot = { x: 100, y: 60 }
  const view = zoomAt(FITTED, 2, spot)
  assert.deepEqual(view, { scale: 2, x: -100, y: -60 })
  assert.deepEqual({ x: (spot.x - view.x) / view.scale, y: (spot.y - view.y) / view.scale }, spot)
})

test('spreading two fingers zooms around them and moving both drags', () => {
  const a = { x: 100, y: 100 }
  const b = { x: 200, y: 100 }
  assert.deepEqual(pinchView(FITTED, a, b, { x: 50, y: 100 }, { x: 250, y: 100 }), { scale: 2, x: -150, y: -100 })
  const zoomed = { scale: 2, x: -100, y: -60 }
  assert.deepEqual(
    pinchView(zoomed, a, b, { x: 70, y: 90 }, { x: 170, y: 90 }),
    { scale: 2, x: -130, y: -70 }
  )
})

test('a touch on the zoomed picture lands on the same spot of the page', () => {
  // the box on screen of a picture zoomed 2x and moved by (-200, -100)
  const box = { left: -200, top: -100, width: 800, height: 600 }
  assert.deepEqual(tapInput({ x: 200, y: 200 }, box, { width: 1200, height: 900 }), { type: 'tap', x: 600, y: 450 })
})

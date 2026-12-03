import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ZOOM, MIN_ZOOM, zoomBy, zoomKey, zoomLabel } from './viewer-zoom.ts'

test('zoom walks the steps both ways and stops at the limits', () => {
  assert.deepEqual([zoomBy(1, 'in'), zoomBy(1, 'out'), zoomBy(1.25, 'out'), zoomBy(3, 'reset')], [1.1, 0.9, 1.1, 1])
  assert.equal(zoomBy(MAX_ZOOM, 'in'), MAX_ZOOM)
  assert.equal(zoomBy(MIN_ZOOM, 'out'), MIN_ZOOM)
  assert.equal(zoomLabel(0.67), '67%')
})

test('Ctrl or ⌘ with =, +, - and 0 zoom; the bare keys do not', () => {
  const key = (k: string, ctrlKey = true, metaKey = false) => zoomKey({ key: k, ctrlKey, metaKey, altKey: false })
  assert.deepEqual([key('='), key('+'), key('-'), key('0')], ['in', 'in', 'out', 'reset'])
  assert.equal(key('-', false, true), 'out')
  assert.equal(key('=', false), null)
  assert.equal(key('a'), null)
})

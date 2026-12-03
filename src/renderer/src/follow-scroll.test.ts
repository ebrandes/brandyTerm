import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFollower, SLACK, type ScrollBox } from './follow-scroll.ts'

/** a scrolling box that clamps like the browser's */
function fakeBox(content: number, view = 400) {
  let top = 0
  const box = {
    clientHeight: view,
    scrollHeight: content,
    get scrollTop() { return Math.min(top, Math.max(0, box.scrollHeight - box.clientHeight)) },
    set scrollTop(v: number) { top = Math.max(0, Math.min(v, box.scrollHeight - box.clientHeight)) }
  }
  return box
}

const end = (b: ScrollBox) => b.scrollHeight - b.clientHeight

/** a conversation just opened */
function opened(content = 1000) {
  const box = fakeBox(content)
  const f = createFollower()
  f.toEnd(box)
  f.scrolled(box)
  return { box, f }
}

function userScrolls(t: ReturnType<typeof opened>, top: number) {
  t.box.scrollTop = top
  t.f.scrolled(t.box)
}

function arrives(t: ReturnType<typeof opened>, height: number) {
  t.box.scrollHeight += height
  t.f.news()
  t.f.resized(t.box)
}

test('at the end, new content is followed', () => {
  const t = opened()
  arrives(t, 300)
  assert.equal(t.box.scrollTop, end(t.box))
  assert.deepEqual(t.f.state(), { following: true, fresh: false })
})

test('a few pixels from the end still follows', () => {
  const t = opened()
  userScrolls(t, end(t.box) - SLACK)
  arrives(t, 80)
  assert.equal(t.box.scrollTop, end(t.box))
})

test('scrolled up, nothing that arrives moves the view', () => {
  const t = opened()
  userScrolls(t, 200)
  assert.equal(t.f.state().following, false)
  for (const height of [40, 600, 2, -30]) arrives(t, height)
  assert.equal(t.box.scrollTop, 200)
  assert.deepEqual(t.f.state(), { following: false, fresh: true })
})

test('just past the slack counts as scrolled up', () => {
  const t = opened()
  userScrolls(t, end(t.box) - SLACK - 1)
  const at = t.box.scrollTop
  arrives(t, 80)
  assert.equal(t.box.scrollTop, at)
})

test('coming back to the end turns following on again', () => {
  const t = opened()
  userScrolls(t, 100)
  arrives(t, 200)
  userScrolls(t, 500)
  assert.equal(t.f.state().following, false)
  userScrolls(t, end(t.box))
  assert.deepEqual(t.f.state(), { following: true, fresh: false })
  arrives(t, 50)
  assert.equal(t.box.scrollTop, end(t.box))
})

test('sending a message goes to the end and keeps following', () => {
  const t = opened()
  userScrolls(t, 100)
  arrives(t, 200)
  t.f.toEnd(t.box)
  assert.equal(t.box.scrollTop, end(t.box))
  assert.deepEqual(t.f.state(), { following: true, fresh: false })
  arrives(t, 70)
  assert.equal(t.box.scrollTop, end(t.box))
})

// the browser reports a scroll one frame later; more content may be in by then
test('a late scroll event from following does not stop following', () => {
  const t = opened()
  t.box.scrollHeight += 100
  t.f.resized(t.box)
  t.box.scrollHeight += 500
  t.f.scrolled(t.box)
  t.f.resized(t.box)
  assert.equal(t.box.scrollTop, end(t.box))
})

test('content shrinking until the end is in view follows again', () => {
  const t = opened()
  userScrolls(t, 300)
  t.box.scrollHeight = 400
  t.f.resized(t.box)
  assert.equal(t.f.state().following, true)
})

test('unfolding something at the end keeps its top in place', () => {
  const t = opened()
  const at = t.box.scrollTop
  t.f.hold()
  t.box.scrollHeight += 500
  t.f.resized(t.box)
  t.f.settle(t.box)
  assert.equal(t.box.scrollTop, at)
  assert.equal(t.f.state().following, false)
})

test('listeners hear only changes', () => {
  const t = opened()
  let calls = 0
  t.f.subscribe(() => calls++)
  arrives(t, 10)
  userScrolls(t, 100)
  userScrolls(t, 90)
  arrives(t, 10)
  arrives(t, 10)
  assert.equal(calls, 2)
})

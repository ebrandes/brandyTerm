import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TabList } from './tabs.ts'

function setup() {
  const destroyed: number[] = []
  let empties = 0
  const tabs = new TabList<{ id: number }>({ destroy: (t) => destroyed.push(t.id), emptied: () => { empties++ } })
  return { tabs, destroyed, empties: () => empties, ids: () => tabs.items.map((t) => t.id) }
}

test('opening adds the tab next to the active one and activates it', () => {
  const { tabs, ids } = setup()
  tabs.open({ id: 1 })
  tabs.open({ id: 2 })
  tabs.activate(1)
  tabs.open({ id: 3 })
  assert.deepEqual(ids(), [1, 3, 2])
  assert.equal(tabs.active?.id, 3)
})

test('closing the active tab destroys it and moves to the neighbour', () => {
  const { tabs, destroyed, ids, empties } = setup()
  for (const id of [1, 2, 3]) tabs.open({ id })
  tabs.activate(2)
  tabs.close(2)
  assert.deepEqual(ids(), [1, 3])
  assert.equal(tabs.active?.id, 3)
  tabs.close(3)
  assert.equal(tabs.active?.id, 1)
  assert.deepEqual(destroyed, [2, 3])
  assert.equal(empties(), 0)
})

test('closing a background tab keeps the active one; unknown ids are ignored', () => {
  const { tabs, destroyed } = setup()
  tabs.open({ id: 1 })
  tabs.open({ id: 2 })
  tabs.close(1)
  tabs.close(99)
  tabs.activate(99)
  assert.equal(tabs.active?.id, 2)
  assert.deepEqual(destroyed, [1])
})

test('closing the last tab closes the browser, once', () => {
  const { tabs, destroyed, empties } = setup()
  tabs.open({ id: 1 })
  tabs.close(1)
  tabs.close(1)
  assert.equal(tabs.active, null)
  assert.deepEqual(destroyed, [1])
  assert.equal(empties(), 1)
})

test('clear destroys every tab without reporting an empty list again', () => {
  const { tabs, destroyed, empties, ids } = setup()
  tabs.open({ id: 1 })
  tabs.open({ id: 2 })
  tabs.clear()
  assert.deepEqual(ids(), [])
  assert.deepEqual(destroyed, [1, 2])
  assert.equal(empties(), 0)
})

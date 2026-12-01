import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openedIn, showThread, toggleThread, type Opened } from './thread-selection.ts'

/** what clicking a project does: no thread asked for */
const clickProject = (id: string): Opened => showThread(id)

test('a project shows its coordinator when coming back from another one', () => {
  let opened = showThread('a', 't1')
  assert.equal(openedIn(opened, 'a'), 't1')
  opened = clickProject('b')
  assert.equal(openedIn(opened, 'b'), undefined)
  opened = clickProject('a')
  assert.equal(openedIn(opened, 'a'), undefined)
})

test('clicking the project already shown leaves the open thread', () => {
  assert.equal(openedIn(clickProject('a'), 'a'), undefined)
})

test('a thread never shows up in a project reached without a click (the shown one was archived or removed)', () => {
  const opened = toggleThread(showThread('a', 't1'), 'b', 't2')
  assert.equal(openedIn(opened, 'a'), undefined)
  assert.equal(openedIn(showThread('a', 't1'), 'b'), undefined)
})

test('an explicit target opens its thread; its card closes it again', () => {
  const opened = showThread('a', 't1')
  assert.equal(openedIn(toggleThread(opened, 'a', 't2'), 'a'), 't2')
  assert.equal(openedIn(toggleThread(opened, 'a', 't1'), 'a'), undefined)
})

const source = (f: string): string => readFileSync(new URL(f, import.meta.url), 'utf8')

test('the sidebar click goes through the path that leaves any thread, and only navigates', () => {
  const app = source('./App.tsx')
  const body = app.match(/const selectProject = \(id: string\) => \{([\s\S]*?)\n  \}/)?.[1] ?? ''
  assert.match(body, /setOpened\(showThread\(id\)\)/)
  // navigating keeps what was typed and leaves threads running
  assert.doesNotMatch(body, /setDrafts|files\.|cancel/)
  assert.match(app, /onSelect=\{selectProject\}/)
  assert.match(app, /const draftKey = project \? `\$\{project\.id\}:\$\{thread\?\.id \?\? 'main'\}` : ''/)
})

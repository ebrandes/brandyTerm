import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sendMode, stopGuarded, STOP_GUARD_MS } from './send-mode.ts'

const at = (stoppable: boolean, draft = '', files = 0) => sendMode({ stoppable, draft, files })

test('running with an empty box shows stop', () => assert.equal(at(true), 'stop'))
test('only blank space still shows stop', () => assert.equal(at(true, '  \n '), 'stop'))
test('typed text shows send', () => assert.equal(at(true, 'oi'), 'send'))
test('a pending attachment shows send', () => assert.equal(at(true, '', 1), 'send'))
test('nothing running shows send', () => assert.equal(at(false), 'send'))

test('a click right after the button turned into stop is ignored', () => {
  assert.equal(stopGuarded(1000, 1000 + STOP_GUARD_MS - 1), true)
  assert.equal(stopGuarded(1000, 1000 + STOP_GUARD_MS), false)
})

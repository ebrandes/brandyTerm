import { test } from 'node:test'
import assert from 'node:assert/strict'
import { busyReason } from './project-busy.ts'
import type { Thread } from './types.ts'

const running = [{ state: 'running' }] as Thread[]

test('a project with a running thread cannot be removed', () => {
  assert.match(busyReason({ threads: running, busy: false, demo: false }) ?? '', /em execução/)
})

test('a demo project can always be removed, even showing a running thread', () => {
  assert.equal(busyReason({ threads: running, busy: true, demo: true }), null)
})

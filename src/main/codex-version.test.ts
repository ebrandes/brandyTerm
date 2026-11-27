import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexOutdated } from './codex-version.ts'

test('only a readable version below the minimum is outdated', () => {
  assert.equal(codexOutdated('codex-cli 0.170.9'), true)
  assert.equal(codexOutdated('codex-cli 0.171.0'), false)
  assert.equal(codexOutdated('codex-cli 1.0.0'), false)
  assert.equal(codexOutdated('codex'), false)
  assert.equal(codexOutdated(undefined), false)
})

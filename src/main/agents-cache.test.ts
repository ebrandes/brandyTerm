import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { agentsCacheFile, loadAgentsCache, saveAgentsCache, startWithCache } from './agents-cache.ts'

const folder = (): string => mkdtempSync(join(tmpdir(), 'brandy-agents-'))
const agents = [{ id: 'claude' as const, name: 'Claude', installed: true, note: 'ok' }]

test('the saved list comes back; a missing or broken file does not', () => {
  const dir = folder()
  const file = agentsCacheFile(join(dir, 'brandyterm-state.json'))
  assert.equal(loadAgentsCache(file), null)
  saveAgentsCache(file, agents)
  assert.deepEqual(loadAgentsCache(file), agents)
  for (const bad of ['{', '[]', '[{"id":1}]', '{"id":"claude"}']) {
    writeFileSync(file, bad)
    assert.equal(loadAgentsCache(file), null, bad)
  }
  rmSync(dir, { recursive: true })
})

test('with a cache the start does not wait for the detection', async () => {
  const dir = folder()
  const file = agentsCacheFile(join(dir, 'brandyterm-state.json'))
  saveAgentsCache(file, agents)
  let shown: unknown
  let detecting = false
  await startWithCache(file, (cached) => (shown = cached), () => {
    detecting = true
    return new Promise(() => {})
  })
  assert.deepEqual(shown, agents)
  assert.equal(detecting, true)
  rmSync(dir, { recursive: true })
})

test('without a cache the start waits for the detection', async () => {
  const dir = folder()
  let done = false
  await startWithCache(join(dir, 'none.json'), () => assert.fail('no cache'), async () => {
    await new Promise((r) => setTimeout(r, 10))
    done = true
  })
  assert.equal(done, true)
  rmSync(dir, { recursive: true })
})

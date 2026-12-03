import test from 'node:test'
import assert from 'node:assert/strict'
import { blockTargets } from './viewer-block.ts'

const link = (disk: string) => ({ dataset: { view: JSON.stringify({ disk }) } })

test('the files to walk through are the links of the clicked link’s own block', () => {
  const block = { querySelectorAll: () => [link('/a.md'), link('/b.md')] }
  const anchor = { closest: (s: string) => (s.includes('.summary') ? block : null) }
  assert.deepEqual(blockTargets(anchor as unknown as Element), [{ disk: '/a.md' }, { disk: '/b.md' }])
})

test('Markdown outside a message block walks its own text; no block, nothing', () => {
  const rich = { querySelectorAll: () => [link('/c.md')] }
  assert.deepEqual(blockTargets({ closest: (s: string) => (s === '.rich' ? rich : null) } as unknown as Element), [{ disk: '/c.md' }])
  assert.deepEqual(blockTargets(null), [])
})

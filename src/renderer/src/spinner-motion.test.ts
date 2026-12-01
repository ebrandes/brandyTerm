// Windows reports "reduce" whenever "Animation effects" is off (common, often for speed), which
// froze every spinner. A spinner is status ("still running"), so the reduced-motion rules that
// stop one must leave Windows out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const NOT_WINDOWS = "html:not([data-platform='win32']) "

/** Selectors inside `prefers-reduced-motion: reduce` blocks that touch a spinner. */
function spinnerSelectors(css: string): string[] {
  const blocks = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)
  return [...blocks]
    .flatMap(([, body]) => [...body.matchAll(/([^{}]+)\{[^{}]*\}/g)])
    .flatMap(([, list]) => list.split(',').map((s) => s.trim()))
    .filter((s) => /\.spin\b|\.pstatus-/.test(s))
}

test('reduced motion never freezes a spinner on Windows', () => {
  const found = (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.css'))
    .flatMap((f) => spinnerSelectors(readFileSync(join(root, f), 'utf8')))
  assert.ok(found.length > 0, 'the other platforms keep their reduced-motion rules')
  assert.deepEqual(found.filter((s) => !s.startsWith(NOT_WINDOWS)), [])
})

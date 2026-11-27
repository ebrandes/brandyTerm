import test from 'node:test'
import assert from 'node:assert/strict'
import { onShowBrowser, openInBrowser } from './browser-links.ts'

function fake(url: string) {
  const calls: string[] = []
  const browser = {
    open: async () => void calls.push('open'),
    get: async () => ({ url }) as never,
    newTab: async () => void calls.push('newTab'),
    navigate: async (to: string) => void calls.push(`navigate ${to}`)
  }
  return { calls, browser }
}

test('without a browser panel on screen the link goes outside', async () => {
  const { calls, browser } = fake('')
  await openInBrowser('https://a.dev', browser, (u) => calls.push(`outside ${u}`))
  assert.deepEqual(calls, ['outside https://a.dev'])
})

test('an empty tab is reused and the panel is shown', async () => {
  const { calls, browser } = fake('')
  const off = onShowBrowser(() => calls.push('show'))
  await openInBrowser('https://a.dev', browser, () => assert.fail('outside'))
  off()
  assert.deepEqual(calls, ['open', 'show', 'navigate https://a.dev'])
})

test('a tab with a page is kept: the link opens in a new one', async () => {
  const { calls, browser } = fake('https://old.dev')
  const off = onShowBrowser(() => calls.push('show'))
  await openInBrowser('https://a.dev', browser, () => assert.fail('outside'))
  off()
  assert.deepEqual(calls, ['open', 'newTab', 'show', 'navigate https://a.dev'])
})

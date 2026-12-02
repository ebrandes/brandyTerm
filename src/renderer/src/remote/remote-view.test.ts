import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BrandyApi } from '../../../shared/api.ts'
import { createRemoteView, typedPath } from './remote-view.ts'

const FILE = { root: { grantId: 'g' }, rel: 'sub dir/index.html', size: 1, mime: 'text/html', kind: 'page' }

function fake(answer: (channel: string, n: number) => unknown) {
  const calls: { channel: string; arg: unknown }[] = []
  const opened: unknown[] = []
  const api = {
    remote: {
      call: async ({ channel, arg }: { channel: string; arg: unknown }) => {
        calls.push({ channel, arg })
        return answer(channel, calls.filter(c => c.channel === channel).length)
      },
      viewOpen: async (a: unknown) => { opened.push(a); return 'brandy-remote://t/' }
    }
  } as unknown as BrandyApi
  return { view: createRemoteView(api), calls, opened }
}

test('a path copied with quotes is read without them', () => {
  assert.equal(typedPath('  "C:\\a b\\c.mp4" '), 'C:\\a b\\c.mp4')
  assert.equal(typedPath("'/x/y.png'"), '/x/y.png')
  assert.equal(typedPath("/x/it's.png"), "/x/it's.png")
})

test('a folder not yet allowed is granted only after the yes, then the file opens', async () => {
  const f = fake((channel, n) => channel === 'view:grant' ? { grantId: 'g' } : n === 1 ? { needsGrant: '/films/a' } : FILE)
  await f.view.open({ machineId: 'm', path: '/films/a/sub dir/index.html' })
  assert.equal(f.view.get()?.step, 'grant')
  assert.deepEqual(f.calls.map(c => c.channel), ['view:locate'])
  await f.view.confirm()
  assert.deepEqual(f.calls[1], { channel: 'view:grant', arg: { path: '/films/a' } })
  const state = f.view.get()!
  assert.equal(state.step, 'open')
  assert.equal(state.step === 'open' && state.url, 'brandy-remote://t/sub%20dir/index.html')
  assert.deepEqual(f.opened, [{ machineId: 'm', root: { grantId: 'g' } }])
})

test('a refused grant stays on the question with the reason; closing grants nothing', async () => {
  const f = fake((channel) => {
    if (channel === 'view:grant') throw new Error("Error invoking remote method 'remote:call': Error: Pasta não permitida")
    return { needsGrant: '/x' }
  })
  await f.view.open({ machineId: 'm', path: '/x/a.png' })
  await f.view.confirm()
  const state = f.view.get()!
  assert.equal(state.step === 'grant' && state.error, 'Pasta não permitida')
  f.view.close()
  await f.view.confirm()
  assert.equal(f.view.get(), null)
  assert.equal(f.calls.filter(c => c.channel === 'view:grant').length, 1)
})

test('errors are shown, a grant that does not cover the file is not asked twice, late answers are dropped', async () => {
  const missing = fake(() => { throw new Error('Arquivo não encontrado') })
  await missing.view.open({ machineId: 'm', path: '/x' })
  assert.deepEqual(missing.view.get(), { machineId: 'm', path: '/x', step: 'error', message: 'Arquivo não encontrado' })
  const loop = fake(() => ({ needsGrant: '/x' }))
  await loop.view.open({ machineId: 'm', path: '/x/a' })
  await loop.view.confirm()
  assert.equal(loop.view.get()?.step, 'error')
  const slow = fake(() => FILE)
  const pending = slow.view.open({ machineId: 'm', path: '/x' })
  slow.view.close()
  await pending
  assert.equal(slow.view.get(), null)
})

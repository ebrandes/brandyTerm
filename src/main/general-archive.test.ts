import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { GeneralMessage } from '../shared/general-chat.ts'
import { archiveGeneral, KEEP_MESSAGES, readGeneralArchive, restoreGeneral } from './general-archive.ts'

const now = Date.parse('2026-11-27T12:00:00Z')
const msg = (id: string, daysAgo: number, over: Partial<GeneralMessage> = {}): GeneralMessage => ({
  id, author: 'user', time: new Date(now - daysAgo * 86_400_000).toISOString(), text: id, ...over
})
const dirFor = (t: { after(fn: () => void): void }) => {
  const dir = mkdtempSync(join(tmpdir(), 'general-arch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const proposal = (state: 'pending' | 'running') => ({ id: 'p', options: [], request: 'x', state })

test('old and excess messages are archived once, pending proposals stay', (t) => {
  const dir = dirFor(t)
  const g = restoreGeneral(undefined, 'codex')
  assert.equal(g.agent, 'codex')
  g.messages = [msg('old', 9), msg('card', 9, { proposal: proposal('pending') }), ...Array.from({ length: KEEP_MESSAGES + 1 }, (_, i) => msg(`n${i}`, 0))]
  archiveGeneral(g, dir, now)
  archiveGeneral(g, dir, now)
  assert.deepEqual(readGeneralArchive(dir).map((m) => m.id), ['old', 'n0'])
  assert.equal(g.archived, 2)
  assert.equal(g.messages[0].id, 'card')
  assert.equal(g.messages.length, KEEP_MESSAGES + 1)
})

test('an unreadable archive is never written over', (t) => {
  const dir = dirFor(t)
  writeFileSync(join(dir, 'general.json'), '{broken')
  const g = restoreGeneral(undefined, 'claude')
  g.messages = [msg('old', 30)]
  archiveGeneral(g, dir, now)
  assert.equal(g.messages.length, 1)
  assert.equal(readFileSync(join(dir, 'general.json'), 'utf8'), '{broken')
})

test('restart: running becomes failed, pending stays, an unanswered message is flagged', () => {
  const saved = restoreGeneral(undefined, 'claude')
  saved.messages = [msg('a', 0, { proposal: proposal('pending') }), msg('b', 0, { proposal: proposal('running') })]
  saved.busy = true
  saved.waiting = 1
  const g = restoreGeneral(JSON.parse(JSON.stringify(saved)), 'codex')
  assert.deepEqual(g.messages.slice(0, 2).map((m) => m.proposal!.state), ['pending', 'failed'])
  assert.match(g.messages[2].text, /interrompida/)
  assert.equal(g.busy, false)
  assert.equal(g.waiting, 0)
  assert.equal(g.agent, 'claude')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { git, setup } from './apply-queue.fixture.ts'
import { configureDiagLog, flushDiagLog } from './diag-log.ts'

type Setup = ReturnType<typeof setup>

/** rewrites the saved queue as the old rule left it: everything waiting for the user */
function asOldRule(s: Setup): void {
  const file = path.join(s.data, 'apply-queue.json')
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const i of saved.items) { i.status = 'approval'; delete i.auto }
  fs.writeFileSync(file, JSON.stringify(saved))
}

const patches = (s: Setup) => fs.readdirSync(path.join(s.data, 'apply-queue')).sort()

test('an old item of another project that could not be reassessed on start is released later', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const app = path.join(s.dir, 'app')
  fs.mkdirSync(app)
  git(app, 'init', '-q')
  const first = s.open(app); await first.start()
  await first.request('p', 't1', { worktree: s.worktree('fora'), title: 'fora' })
  first.stop()
  asOldRule(s)
  // the project is not there yet when the app starts
  const projects = s.host.state.projects.splice(0)
  const q = s.open(app); await q.start(); t.after(() => q.stop())
  assert.equal(q.list()[0].status, 'approval')
  s.host.state.projects.push(...projects)
  await q.tick()
  assert.deepEqual([q.list()[0].status, q.list()[0].auto], ['pending', true])
  await s.idle(q)
  assert.equal(s.landed('fora'), true)
})

test('BrandyTerm reached through a symlink still waits for approval', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const link = path.join(s.dir, 'atalho')
  fs.symlinkSync(s.repo, link)
  s.project.path = link
  const q = s.open(); await q.start(); t.after(() => q.stop())
  const r = await q.request('p', 't1', { worktree: s.worktree('core'), title: 'core' })
  assert.equal(r.auto, false)
})

test('what needs approval keeps waiting however often it is reassessed', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const q = s.open(); await q.start(); t.after(() => q.stop())
  await q.request('p', 't1', { worktree: s.worktree('core'), title: 'core' })
  for (let n = 0; n < 3; n++) await s.idle(q)
  assert.deepEqual([q.list()[0].status, q.list()[0].auto, s.landed('core')], ['approval', undefined, false])
})

test('replaced requests and orphan files leave no patch behind', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const first = s.open(); await first.start()
  const wt = s.worktree('um')
  await first.request('p', 't1', { worktree: wt, title: 'um' })
  await first.request('p', 't1', { worktree: wt, title: 'um de novo' })
  assert.deepEqual(patches(s), [`${first.list()[0].id}.patch`])
  first.stop()
  fs.writeFileSync(path.join(s.data, 'apply-queue', 'velho.patch'), 'x')
  const q = s.open(); await q.start(); t.after(() => q.stop())
  assert.deepEqual(patches(s), [`${q.list()[0].id}.patch`])
})

test('the log says why a request waits or not, once per decision', async (t) => {
  const s = setup(); t.after(s.cleanup)
  const dir = path.join(s.dir, 'logs')
  configureDiagLog({ dir, debug: false })
  t.after(() => configureDiagLog(null))
  const q = s.open(); await q.start(); t.after(() => q.stop())
  await q.request('p', 't1', { worktree: s.worktree('core'), title: 'core' })
  await q.tick()
  await q.tick()
  await flushDiagLog()
  const lines = fs.readFileSync(path.join(dir, 'apply.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 1)
  const { id, project, root, appTop, restart, result } = lines[0].data
  assert.deepEqual([id, project, restart, result], [q.list()[0].id, 'P', ['src/main/core.txt'], 'approval'])
  assert.equal(root, appTop)
})

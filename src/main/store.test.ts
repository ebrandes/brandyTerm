import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JsonStore, type Persisted } from './store.ts'

const good = (name: string): Persisted => ({ version: 1, projects: [{ id: name } as Persisted['projects'][number]] })
const zeros = '\0'.repeat(64)

function setup(t: { after: (f: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'brandy-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, file: join(dir, 'state.json') }
}

const corrupt = (dir: string) => readdirSync(dir).filter((f) => f.includes('.corrupt-'))

test('saves and loads the snapshot, keeping the previous one as .bak', (t) => {
  const { file } = setup(t)
  const store = new JsonStore(file)
  store.schedule(() => good('a'))
  store.flush()
  store.schedule(() => good('b'))
  store.flush()
  assert.equal(new JsonStore(file).load()?.projects[0].id, 'b')
  assert.equal(JSON.parse(readFileSync(file + '.bak', 'utf8')).projects[0].id, 'a')
})

test('main file zeroed by a power cut: loads the backup and the next write keeps it', (t) => {
  const { dir, file } = setup(t)
  writeFileSync(file, zeros)
  writeFileSync(file + '.bak', JSON.stringify(good('ok')))
  const store = new JsonStore(file)
  assert.equal(store.load()?.projects[0].id, 'ok')
  assert.equal(corrupt(dir).length, 1)
  store.schedule(() => good('new'))
  store.flush()
  assert.equal(JSON.parse(readFileSync(file + '.bak', 'utf8')).projects[0].id, 'ok')
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).projects[0].id, 'new')
})

test('both copies unreadable: they are set aside and never overwritten', (t) => {
  const { dir, file } = setup(t)
  writeFileSync(file, zeros)
  writeFileSync(file + '.bak', '{ "version": 1, "proj')
  const store = new JsonStore(file)
  assert.equal(store.load(), null)
  assert.equal(existsSync(file), false)
  assert.equal(existsSync(file + '.bak'), false)
  store.schedule(() => good('demo'))
  store.flush()
  store.schedule(() => good('demo2'))
  store.flush()
  const kept = corrupt(dir).map((f) => readFileSync(join(dir, f), 'utf8')).sort()
  assert.deepEqual(kept, ['{ "version": 1, "proj', zeros].sort())
})

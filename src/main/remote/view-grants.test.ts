import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ViewGrants } from './view-grants.ts'

const dir = () => mkdtempSync(join(tmpdir(), 'vg-'))
const entry = (deviceId: string, d = '/films/a') => ({ dir: d, asked: d, identity: '1:2', deviceId })

test('grants survive a restart and are listed per device', () => {
  const base = dir()
  const store = new ViewGrants(base)
  const a = store.add(entry('devA'))
  store.add(entry('devB'))
  const again = new ViewGrants(base)
  assert.equal(again.list().length, 2)
  assert.deepEqual(again.list('devA').map(g => g.id), [a.id])
})

test('the same folder granted twice to a device is one entry; revoke removes it', () => {
  const store = new ViewGrants(dir())
  store.add(entry('devA'))
  const second = store.add(entry('devA'))
  assert.deepEqual(store.list().map(g => g.id), [second.id])
  store.revoke(second.id)
  assert.deepEqual(store.list(), [])
})

test('keepDevices drops the grants of unpaired devices', () => {
  const store = new ViewGrants(dir())
  store.add(entry('devA'))
  store.add(entry('devB'))
  store.keepDevices(new Set(['devB']))
  assert.deepEqual(store.list().map(g => g.deviceId), ['devB'])
})

test('a corrupt file grants nothing and is kept aside; malformed entries are ignored', () => {
  const base = dir()
  writeFileSync(join(base, 'remote-view-grants.json'), '{not json')
  assert.deepEqual(new ViewGrants(base).list(), [])
  assert.ok(readdirSync(base).some(n => n.includes('.corrupt-')))
  writeFileSync(join(base, 'remote-view-grants.json'), JSON.stringify([{ id: 'x', dir: '/' }, null]))
  const store = new ViewGrants(base)
  assert.deepEqual(store.list(), [])
  store.add(entry('devA'))
  assert.equal(JSON.parse(readFileSync(join(base, 'remote-view-grants.json'), 'utf8')).length, 1)
})

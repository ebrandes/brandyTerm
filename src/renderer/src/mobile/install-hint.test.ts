import test from 'node:test'
import assert from 'node:assert/strict'
import { installHint } from './install-hint.ts'

test('the install steps fit the phone, and an installed app shows none', () => {
  assert.match(installHint('Mozilla/5.0 (iPhone)', false)!, /Tela de Início/)
  assert.match(installHint('Mozilla/5.0 (Linux; Android 15)', false)!, /atalho/)
  assert.equal(installHint('Mozilla/5.0 (iPhone)', true), null)
  assert.equal(installHint('Mozilla/5.0 (Macintosh)', false), null)
})

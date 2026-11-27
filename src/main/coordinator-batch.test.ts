import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchText } from './coordinator-batch.ts'

test('a single message goes as written', () => {
  assert.equal(batchText([{ text: 'arrumar o login' }]), 'arrumar o login')
})

test('messages sent in a row go as one numbered list, told to be read together', () => {
  const text = batchText([{ text: 'arrumar o login' }, { text: 'ah, e o logout' }, { text: '' }])
  assert.match(text, /^[^\n]*em sequência[^\n]*completar ou corrigir[^\n]*um pedido só/)
  assert.match(text, /\n1\. arrumar o login\n2\. ah, e o logout\n3\. \(veja os anexos\)$/)
})

test('the following lines of a message stay inside its item', () => {
  assert.match(batchText([{ text: 'a\nb' }, { text: 'c' }]), /1\. a\n {3}b\n2\. c$/)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Project, Thread, ThreadState } from '../../../shared/types.ts'
import { pickTheme, type ThemedMachine } from './phone-theme.ts'
import { atBottom, keyboardOpen } from './scroll.ts'
import { machineMarks, threadMark, threadQuestions } from './thread-view.ts'

const thread = (state: ThreadState, extra: Partial<Thread> = {}): Thread => ({ state, ...extra }) as Thread
const project = (threads: Thread[], extra: Partial<Project> = {}): Project => ({ threads, ...extra }) as Project

test('on a computer screen the phone wears its theme; on the lists, the first one known', () => {
  const machines: ThemedMachine[] = [{ id: 'a' }, { id: 'b', theme: 'claro' }, { id: 'c', theme: 'grafite' }]
  assert.equal(pickTheme(machines, 'c'), 'grafite')
  assert.equal(pickTheme(machines), 'claro')
  // not answered yet: keep what is on
  assert.equal(pickTheme(machines, 'a'), undefined)
  assert.equal(pickTheme([]), undefined)
})

test('waiting for you wins over running', () => {
  assert.equal(threadMark(thread('running')), 'running')
  assert.equal(threadMark(thread('waiting')), 'waiting')
  assert.equal(threadMark(thread('running', { approval: {} as Thread['approval'] })), 'waiting')
  assert.equal(threadMark(thread('done')), 'idle')
})

test('a computer shows what runs and what waits, leaving out archived and retired', () => {
  assert.deepEqual(machineMarks([]), { running: false, waiting: 0 })
  assert.deepEqual(
    machineMarks([project([thread('waiting'), thread('running')]), project([thread('waiting')])]),
    { running: true, waiting: 2 }
  )
  assert.equal(machineMarks([project([], { busy: true })]).running, true)
  assert.deepEqual(
    machineMarks([
      project([thread('running'), thread('waiting')], { archivedAt: '2026-01-01' }),
      project([thread('running', { retired: { reason: 'discarded', at: '2026-01-01' } })])
    ]),
    { running: false, waiting: 0 }
  )
})

test('the view follows new output only near the end', () => {
  assert.equal(atBottom(560, 400, 1000), true)
  assert.equal(atBottom(559, 400, 1000), false)
})

test('the browser bars are not the keyboard', () => {
  assert.equal(keyboardOpen(844, 760), false)
  assert.equal(keyboardOpen(844, 500), true)
})

test('a question still being completed is not offered on the phone', () => {
  assert.deepEqual(threadQuestions(thread('waiting', { question: { text: 'Qual?', preparing: true } })), [])
})

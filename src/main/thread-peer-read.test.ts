import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ApplyItem } from '../shared/apply-queue.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import { readThread } from './thread-peer-read.ts'

const th = (id: string, title: string, extra: Partial<Thread> = {}) => ({ id, title, state: 'done', agent: 'claude', objective: `faça ${title}`, messages: [] as Message[], ...extra }) as Thread
const project = (threads: Thread[]) => ({ threads }) as Project

test('without a title it lists the other threads, not the reader nor retired ones', () => {
  const me = th('r', 'Revisora')
  const p = project([me, th('a', 'Autora', { summary: 'fez X' }), th('o', 'Velha', { retired: { reason: 'discarded', at: '' } })])
  const out = readThread(p, me, {}, [])
  assert.match(out, /“Autora”.*fez X/)
  assert.doesNotMatch(out, /Revisora|Velha/)
})

test('with a title it gives the work, the files and the diff command of its worktrees', () => {
  const me = th('r', 'Revisora')
  const a = th('a', 'Autora do login', { pending: 'falta teste', files: [{ path: 'src/x.ts', op: 'write', at: '' }] })
  a.messages.push({ id: '1', author: 'agent', text: 'z'.repeat(5000), time: '' } as Message)
  const items = [
    { threadId: 'a', worktree: '/w/a', branch: 'feat/a', base: 'B', head: 'H', status: 'pending' },
    { threadId: 'other', worktree: '/w/o', branch: 'feat/o', base: 'B2', head: 'H2', status: 'pending' }
  ] as unknown as ApplyItem[]
  const out = readThread(project([me, a]), me, { title: 'Autora do login' }, items)
  assert.match(out, /Pendente: falta teste/)
  assert.match(out, /src\/x\.ts \(criado\)/)
  assert.match(out, /git -C "\/w\/a" diff B\.\.H/)
  assert.doesNotMatch(out, /\/w\/o/)
  assert.ok(out.length < 6000)
})

test('an unknown title is an error, and so is reading oneself', () => {
  const me = th('r', 'Revisora')
  const p = project([me])
  assert.throws(() => readThread(p, me, { title: 'Inexistente aqui' }, []), /Não achei/)
  assert.throws(() => readThread(p, me, { title: 'Revisora' }, []), /Não achei/)
})

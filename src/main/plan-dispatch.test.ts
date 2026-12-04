import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dispatchReplies, retireReplaced, withNotes } from './plan-dispatch.ts'
import type { PlannedTask } from './coordinator.ts'
import type { Project, Thread } from '../shared/types.ts'

const th = (id: string, title: string, state: Thread['state']) => ({ id, title, state }) as Thread
const project = (threads: Thread[]) => ({ threads }) as Project

/** stands in for Engine.sendToThread: records what reached each thread */
function sender() {
  const sent: { threadId: string; text: string }[] = []
  const asked: { threadId: string; question: string }[] = []
  let note = ''
  return {
    sent,
    asked,
    setNote: (n: string) => void (note = n),
    sendToThread: (_p: Project, threadId: string, text: string) => void sent.push({ threadId, text }),
    askThread: (_p: Project, t: Thread, question: string) => (asked.push({ threadId: t.id, question }), note)
  }
}

test('resume restarts an interrupted thread with the given text', () => {
  const p = project([th('a', 'Conector MCP Context7', 'interrupted'), th('b', 'Logs MCP', 'interrupted')])
  const s = sender()
  const r = dispatchReplies(s, p, { answers: [], ask: [], resume: [{ threadTitle: 'Conector MCP Context7', text: 'Continue de onde parou.' }] })
  assert.deepEqual(s.sent, [{ threadId: 'a', text: 'Continue de onde parou.' }])
  assert.deepEqual(r.resumed, ['a'])
  assert.deepEqual(r.notes, [])
})

test('resume with an ambiguous title resumes nothing and says why', () => {
  const p = project([th('a', 'Corrigir MCP Context7', 'interrupted'), th('b', 'Corrigir MCP logs', 'interrupted')])
  const s = sender()
  const r = dispatchReplies(s, p, { answers: [], ask: [], resume: [{ threadTitle: 'Corrigir MCP', text: 'siga' }] })
  assert.deepEqual(s.sent, [])
  assert.deepEqual(r.resumed, [])
  assert.equal(r.notes.length, 1)
  assert.match(r.notes[0], /ambíguo/)
  assert.match(r.notes[0], /Corrigir MCP Context7/)
  assert.match(r.notes[0], /Corrigir MCP logs/)
})

test('resume with an unknown title is reported', () => {
  const s = sender()
  const r = dispatchReplies(s, project([th('a', 'Outra', 'interrupted')]), { answers: [], ask: [], resume: [{ threadTitle: 'Nada disso', text: 'siga' }] })
  assert.deepEqual(s.sent, [])
  assert.match(r.notes[0], /Nada disso/)
})

test('resume skips threads that are not interrupted, and retired ones', () => {
  const retired = { ...th('b', 'Logs MCP', 'interrupted'), retired: { reason: 'superseded', at: 'x' } } as Thread
  const p = project([th('a', 'Conector MCP', 'running'), retired])
  const s = sender()
  const r = dispatchReplies(s, p, { answers: [], ask: [], resume: [{ threadTitle: 'Conector MCP', text: 'siga' }, { threadTitle: 'Logs MCP', text: 'siga' }] })
  assert.deepEqual(s.sent, [])
  assert.equal(r.notes.length, 2)
})

test('answers still reach only threads waiting for the user, by unique prefix too', () => {
  const p = project([th('a', 'Escolher banco de dados', 'waiting'), th('b', 'Escolher banco antigo', 'interrupted')])
  const s = sender()
  const r = dispatchReplies(s, p, { answers: [{ threadTitle: 'Escolher banco', text: 'Postgres' }], ask: [], resume: [] })
  assert.deepEqual(s.sent, [{ threadId: 'a', text: 'Postgres' }])
  assert.deepEqual(r.notes, [])
})

const task = (title: string, replaces?: string): PlannedTask => ({ title, objective: 'o', agent: 'claude', effort: 'medium', replaces })

test('a task that replaces an interrupted thread marks the old one superseded, pointing to the new one', () => {
  const old = th('a', 'Logs MCP', 'interrupted')
  const fresh = th('n', 'Logs MCP v2', 'queued')
  const p = project([old, fresh])
  const notes = retireReplaced(p, [task('Logs MCP v2', 'Logs MCP')], [fresh])
  assert.deepEqual(notes, [])
  assert.equal(old.retired?.reason, 'superseded')
  assert.equal(old.retired?.by, 'n')
  assert.equal(old.retired?.byTitle, 'Logs MCP v2')
  assert.equal(old.state, 'interrupted')
  assert.match(old.note ?? '', /Logs MCP v2/)
})

test('replaces with an unknown title marks nothing and is reported', () => {
  const old = th('a', 'Logs MCP', 'interrupted')
  const fresh = th('n', 'Nova', 'queued')
  const notes = retireReplaced(project([old, fresh]), [task('Nova', 'Inexistente')], [fresh])
  assert.equal(old.retired, undefined)
  assert.match(notes[0], /Inexistente/)
})

test('notes are appended to the reply as a warning', () => {
  assert.equal(withNotes('Feito.', []), 'Feito.')
  assert.match(withNotes('Feito.', ['x', 'y']), /^Feito\.\n\n\*\*Aviso:\*\*[\s\S]*- x\n- y$/)
})

const live = (id: string, title: string, state: Thread['state']) => ({ ...th(id, title, state), sessionId: 's' }) as Thread

test('ask goes to the matching thread (any non-retired thread with a session)', () => {
  const s = sender()
  const r = dispatchReplies(s, project([live('a', 'Logs MCP', 'done')]), { answers: [], resume: [], ask: [{ threadTitle: 'Logs MCP', text: 'O que mudou?' }] })
  assert.deepEqual(s.asked, [{ threadId: 'a', question: 'O que mudou?' }])
  assert.deepEqual(s.sent, [])
  assert.deepEqual(r.notes, [])
})

test('ask with an unknown title becomes a note', () => {
  const s = sender()
  const r = dispatchReplies(s, project([th('a', 'Sem sessão', 'done')]), { answers: [], resume: [], ask: [{ threadTitle: 'X', text: '?' }, { threadTitle: 'Sem sessão', text: '?' }] })
  assert.deepEqual(s.asked, [])
  assert.equal(r.notes[0], 'Pergunta não enviada: nenhuma thread disponível com o título “X”.')
  assert.equal(r.notes.length, 2)
})

test('the askThread note (busy, no session) is added to notes', () => {
  const s = sender()
  s.setNote('A thread está ocupada.')
  const r = dispatchReplies(s, project([live('a', 'Logs MCP', 'running')]), { answers: [], resume: [], ask: [{ threadTitle: 'Logs MCP', text: '?' }] })
  assert.deepEqual(r.notes, ['A thread está ocupada.'])
})

const none = { answers: [], ask: [], resume: [] }

test('forward reaches a running, queued or finished thread and lists it as forwarded', () => {
  for (const state of ['running', 'queued', 'done'] as const) {
    const s = sender()
    const r = dispatchReplies(s, project([th('a', 'Logs MCP', state)]), { ...none, forward: [{ threadTitle: 'Logs MCP', text: 'inclua o stderr' }] })
    assert.deepEqual(s.sent, [{ threadId: 'a', text: 'inclua o stderr' }], state)
    assert.deepEqual([r.forwarded, r.resumed, r.notes], [['a'], [], []], state)
  }
})

test('forward reopens a done thread closed by the coordinator', () => {
  const closed = { ...th('a', 'Logs MCP', 'done'), resolved: true, note: 'Fechada pelo coordenador', review: 'rodar o teste' } as Thread
  const s = sender()
  const r = dispatchReplies(s, project([closed]), { ...none, forward: [{ threadTitle: 'Logs MCP', text: 'ajuste o stderr' }] })
  assert.deepEqual(s.sent, [{ threadId: 'a', text: 'ajuste o stderr' }])
  assert.deepEqual(r.forwarded, ['a'])
})

test('forward leaves alone threads that are waiting, interrupted, failed, cancelled or retired', () => {
  const retired = { ...th('a', 'Logs MCP', 'done'), retired: { reason: 'discarded', at: 'x' } } as Thread
  const others = (['waiting', 'interrupted', 'failed', 'cancelled'] as const).map((state) => th('a', 'Logs MCP', state))
  for (const t of [retired, ...others]) {
    const s = sender()
    const r = dispatchReplies(s, project([t]), { ...none, forward: [{ threadTitle: 'Logs MCP', text: 'x' }] })
    assert.deepEqual([s.sent, r.forwarded], [[], []], t.state)
    assert.match(r.notes[0], /^Complemento não repassado/)
  }
})

test('forward with an ambiguous title sends nothing and names the candidates', () => {
  const s = sender()
  const p = project([th('a', 'Corrigir MCP Context7', 'running'), th('b', 'Corrigir MCP logs', 'queued')])
  const r = dispatchReplies(s, p, { ...none, forward: [{ threadTitle: 'Corrigir MCP', text: 'x' }] })
  assert.deepEqual(s.sent, [])
  assert.match(r.notes[0], /ambíguo.*Corrigir MCP Context7.*Corrigir MCP logs/)
})

test('a thread answered in the same plan takes the complement after the answer', () => {
  const t = th('a', 'Banco', 'waiting')
  const s = sender()
  const run = { ...s, sendToThread: (p: Project, id: string, text: string) => (s.sendToThread(p, id, text), void (t.state = 'running')) }
  const r = dispatchReplies(run, project([t]), { ...none, answers: [{ threadTitle: 'Banco', text: 'Postgres' }], forward: [{ threadTitle: 'Banco', text: 'na versão 16' }] })
  assert.deepEqual(s.sent.map((x) => x.text), ['Postgres', 'na versão 16'])
  assert.deepEqual(r.notes, [])
})

test('forward to a thread starts its exchanges with other threads over', () => {
  const a = th('a', 'Logs MCP', 'running')
  const b = th('b', 'Revisora', 'running')
  a.peers = { b: { title: 'Revisora', sent: 3 } }
  b.peers = { a: { title: 'Logs MCP', sent: 3 } }
  dispatchReplies(sender(), project([a, b]), { ...none, forward: [{ threadTitle: 'Logs MCP', text: 'x' }] })
  assert.equal(a.peers, undefined)
  assert.equal(b.peers, undefined)
})

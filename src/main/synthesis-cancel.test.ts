import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maybeSynthesize } from './synthesis.ts'
import { CANCELLED } from './coordinator-cancel.ts'
import type { Engine } from './engine.ts'
import type { Message, Project, Thread } from '../shared/types.ts'

test('a cancelled synthesis posts the thread results without reporting a failure', async () => {
  const t = { id: 't', requestId: 'r', title: 'Vozes', objective: 'x', state: 'done', summary: 'feito', agent: 'claude', messages: [] } as unknown as Thread
  const p = { id: 'p', name: 'Demo', threads: [t], processes: [], messages: [] as Message[], synthesized: [], coordinator: { usage: {}, turns: 0 } } as unknown as Project
  const errors: string[] = []
  let job: Promise<void> | undefined
  const engine = {
    enqueue: (_p: Project, run: () => Promise<void>) => void (job = run()),
    coordAgent: () => undefined,
    askCoordinator: async () => ({ error: CANCELLED }),
    msg: (author: Message['author'], text: string, extra?: Partial<Message>) => ({ id: 'm', author, time: new Date().toISOString(), text, ...extra }),
    fail: (_p: Project, text: string) => void errors.push(text),
    touch: () => {},
    reporter: { writing: () => false }
  } as unknown as Engine
  maybeSynthesize(engine, p, 'r')
  await job
  assert.deepEqual(p.messages.map((m) => [m.text, m.summaries?.length]), [['Síntese cancelada. Resultado das threads abaixo.', 1]])
  assert.equal(errors.length, 0)
  assert.equal(t.reporting, undefined)
})

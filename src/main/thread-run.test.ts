import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runThread, type RunHost } from './thread-run.ts'
import type { Message, Project, Thread } from '../shared/types.ts'
import type { RunOpts } from './adapters/types.ts'
import type { RunResult } from './run.ts'
import { FREE_TEXT_REPLY } from '../shared/ask-sample.ts'
import { ThreadApprovals } from './approvals.ts'

const usage = { input: 10, output: 5, cached: 0, costUsd: 0 }
const ok = (text: string, sessionId: string): RunResult => ({ done: { kind: 'done', ok: true, text }, sessionId, usage })
const bad: RunResult = { done: { kind: 'done', ok: false, text: '', error: 'limite' }, usage }

function rig(results: (RunResult | Promise<RunResult>)[], over: Partial<Thread> = {}) {
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', messages: [], threads: [] } as unknown as Project
  const t = {
    id: 't', title: 'Login', agent: 'claude', objective: 'arrumar o login', model: 'sonnet', effort: 'medium', state: 'queued',
    plan: { model: 'fable', effort: 'medium' }, messages: [], todos: [], steps: [], usage: { input: 0, output: 0, cached: 0, measured: false }, ...over
  } as unknown as Thread
  const runs: RunOpts[] = []
  const finished: boolean[] = []
  const log: string[] = []
  const states: string[] = []
  const host: RunHost = {
    handles: new Map(),
    approvals: { ask: async () => 'deny', drop: () => {} } as unknown as RunHost['approvals'],
    pluginsFor: () => [],
    msg: (author, text, extra) => ({ id: String(Math.random()), author, text, time: '', ...extra }) as Message,
    touch: () => {},
    reporter: { cancel: () => log.push('reporter.cancel'), afterRun: () => log.push('reporter.afterRun'), complete: () => false },
    finished: (_p, _t, direct) => (log.push('finished'), finished.push(direct)),
    pump: () => log.push('pump')
  }
  const start = (prompt: string, direct: boolean) =>
    runThread(host, p, t, prompt, direct, undefined, (_t, opts) => {
      runs.push(opts)
      states.push(t.state)
      return { handle: { done: Promise.resolve(), cancel() {} }, result: Promise.resolve(results.shift()!) }
    })
  const settle = () => new Promise((r) => setTimeout(r, 5))
  return { p, t, runs, finished, states, start, settle, log, host }
}

test('plan then execution: one stop, a fresh session, the plan shown and carried', async () => {
  const r = rig([ok('1. mexer em `a.ts`', 's-plan'), ok('**Resultado:** feito\nRESUMO: login corrigido', 's-exec')])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.model, o.tools, o.sessionId]), [['fable', 'readonly', undefined], ['sonnet', 'work', undefined]])
  assert.ok(r.runs[1].prompt.includes('1. mexer em `a.ts`'))
  assert.deepEqual(r.finished, [false])
  assert.deepEqual(r.states, ['running', 'running'])
  assert.deepEqual([r.t.state, r.t.sessionId, r.t.plan!.sessionId], ['done', 's-exec', 's-plan'])
  assert.deepEqual(r.t.messages.map((m) => [m.author, !!m.plan]), [['agent', true], ['agent', false]])
  assert.deepEqual([r.t.usage.input, r.t.plan!.usage!.input], [20, 10])
})

test('a plan question waits; the answer resumes the plan session and reports directly at the end', async () => {
  const r = rig([ok('PERGUNTA: qual banco?', 's-plan'), ok('1. usar postgres', 's-plan'), ok('RESUMO: feito', 's-exec')])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  assert.deepEqual([r.t.state, r.finished.length, r.p.messages.length], ['waiting', 1, 1])
  r.start('postgres', true)
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.model, o.tools, o.sessionId]), [['fable', 'readonly', undefined], ['fable', 'readonly', 's-plan'], ['sonnet', 'work', undefined]])
  assert.deepEqual(r.finished, [false, true])
  assert.equal(r.t.state, 'done')
})

test('a plan that answers ends the thread without execution', async () => {
  const r = rig([ok('**Resultado:** nada a mudar\nRESUMO: já estava certo', 's-plan')])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  assert.deepEqual([r.runs.length, r.t.state, r.t.summary, r.t.plan!.done], [1, 'done', 'já estava certo', true])
})

test('a failed plan runs once on opus alone; if that fails too the thread fails', async () => {
  const r = rig([bad, bad])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.model, o.effort, o.tools]), [['fable', 'medium', 'readonly'], ['opus', 'high', 'work']])
  assert.ok(!r.runs[1].prompt.includes('Plano (feito por outro modelo'))
  assert.deepEqual([r.t.state, r.finished.length], ['failed', 1])
  assert.match(r.t.messages[0].text, /Plano indisponível \(limite\)/)
})

test('a thread without a plan runs as before', async () => {
  const r = rig([ok('RESUMO: ok', 's1')], { plan: undefined, model: 'opus', effort: 'high' })
  r.start('PROMPT', false)
  await r.settle()
  assert.deepEqual(r.runs.map((o) => [o.model, o.effort, o.tools]), [['opus', 'high', 'work']])
  assert.equal(r.t.state, 'done')
})

test('a run stops the silent report first; a queued question and the queue run after the stop, not between phases', async () => {
  const r = rig([ok('1. mexer em `a.ts`', 's-plan'), ok('RESUMO: feito', 's-exec')])
  r.start('PROMPT DE PLANO', false)
  assert.deepEqual(r.log, ['reporter.cancel'])
  await r.settle()
  assert.deepEqual(r.log.filter((x) => x !== 'reporter.cancel'), ['finished', 'reporter.afterRun', 'pump'])
})

test('a planning run cancelled from outside (project removed, app quitting) does not fall back to opus', async () => {
  const r = rig([bad])
  r.start('PROMPT DE PLANO', false)
  r.host.handles.get('t')!.cancel()
  await r.settle()
  assert.equal(r.runs.length, 1)
  assert.deepEqual([r.t.plan!.done, r.t.model], [undefined, 'sonnet'])
})

test('the end of a run that was replaced leaves the new run alone', async () => {
  let endOld!: (r: RunResult) => void
  const r = rig([new Promise<RunResult>((res) => (endOld = res)), new Promise<RunResult>(() => {})])
  r.start('PROMPT DE PLANO', false)
  r.t.state = 'cancelled'
  r.start('de novo', true)
  const current = r.host.handles.get('t')
  endOld(bad)
  await r.settle()
  assert.equal(r.runs.length, 2)
  assert.equal(r.host.handles.get('t'), current)
  assert.deepEqual([r.t.state, r.finished.length], ['running', 0])
})

test('a new turn clears the sent mark, even one left by the cancelled short report', async () => {
  const r = rig([ok('RESUMO: feito', 's')], { plan: undefined, reporting: true, reportError: 'limite' })
  r.host.reporter.cancel = () => void (r.t.reportedAt = '2026-11-25T10:00:00.000Z')
  r.start('de novo', true)
  assert.deepEqual([r.t.reportedAt, r.t.reportError, r.t.reporting], [undefined, undefined, undefined])
  await r.settle()
})

test('a final reply with free-text questions waits for the user instead of resolving', async () => {
  const r = rig([ok(FREE_TEXT_REPLY, 's1')], { plan: undefined, model: 'opus', effort: 'high' })
  r.start('/critique apps/site', true)
  await r.settle()
  assert.equal(r.t.state, 'waiting')
  assert.ok(!r.t.resolved)
  const ask = r.p.messages.at(-1)!.ask!
  assert.deepEqual([ask.threadId, ask.question, ask.more?.length], ['t', 'Por onde começar?', 3])
  assert.equal(r.runs[0].appendSystem?.includes('PERGUNTA:'), true)
})

/** a run that stays alive, wired to the real approvals queue */
function live(agent: Thread['agent'], allowAll?: boolean) {
  const r = rig([new Promise<RunResult>(() => {})], { plan: undefined, agent })
  r.host.approvals = new ThreadApprovals(() => {})
  r.p.allowAll = allowAll
  r.start('PROMPT', false)
  const ask = () => r.runs[0].approve!({ tool: 'Bash', input: { command: 'npm test' }, summary: 'npm test', signal: new AbortController().signal })
  /** the decision, or 'card' while the user still has to answer */
  const outcome = () => Promise.race([ask(), r.settle().then(() => 'card')])
  return { ...r, outcome }
}

test('project allow-all: the run asks nothing; without it the card shows', async () => {
  const on = live('claude', true)
  assert.equal(await on.outcome(), 'allow')
  assert.deepEqual([on.t.approval, on.t.allowAll], [undefined, undefined])
  const off = live('claude')
  assert.equal(await off.outcome(), 'card')
  assert.equal(off.t.approval?.summary, 'npm test')
})

test('project allow-all is read at each request: turning it on or off reaches a run already going', async () => {
  const r = live('claude')
  r.p.allowAll = true
  assert.equal(await r.outcome(), 'allow')
  r.p.allowAll = undefined
  assert.equal(await r.outcome(), 'card')
})

test('the run is launched with the project allow-all: codex opens the network from it', () => {
  const launch = (allowAll?: boolean) => live('codex', allowAll).runs[0]
  assert.deepEqual([launch(true).allowAll, launch(false).allowAll, launch(undefined).allowAll], [true, false, false])
})

test('threads run with the later compaction point, whatever the model window', async () => {
  for (const [limit, expected] of [[1_000_000, 160_000], [200_000, 160_000], [undefined, 160_000], [90_000, 100_000]] as const) {
    const r = rig([ok('RESUMO: ok', 's1')], { plan: undefined, agent: 'codex', context: limit ? { used: 1, limit } : undefined })
    r.start('pedido', true)
    await r.settle()
    assert.equal(r.runs[0].autocompact, expected, String(limit))
  }
})

test('a plan that runs out of context is announced in Portuguese', async () => {
  const thrash: RunResult = { done: { kind: 'done', ok: false, text: '', error: 'Autocompact is thrashing: the context refilled to the limit' }, usage }
  const r = rig([thrash, ok('RESUMO: ok', 's-exec')])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  const note = r.t.messages.find((m) => m.text.startsWith('Plano indisponível'))!.text
  assert.match(note, /Contexto esgotado/)
  assert.doesNotMatch(note, /thrashing/)
})

test('a work run holds for background tasks by what its answer says; the planning one does not', async () => {
  const r = rig([ok('1. mexer em `a.ts`', 's-plan'), ok('RESUMO: feito', 's-exec')])
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  assert.equal(r.runs[0].holdBackground, undefined)
  const hold = r.runs[1].holdBackground!
  assert.equal(hold('**O que mudou:** servidor no ar.\nRESUMO: no ar'), 90_000)
  assert.equal(hold('RESUMO: medindo. Quando acabar, continuo sozinho.'), 30 * 60_000)
  assert.equal(hold('Rodando a medição.'), 30 * 60_000)
  r.t.queued = [{ id: 'q', text: 'oi', time: '', state: 'queued' }]
  assert.equal(hold('Rodando a medição.'), 0)
})

test('a turn that stops halfway is reported as stopped, not synthesized as done', async () => {
  const r = rig([ok('Quando a medição acabar, continuo sozinho.', 's')], { plan: undefined })
  r.start('x', false)
  await r.settle()
  assert.deepEqual([r.t.state, r.finished.length], ['interrupted', 1])
})

test('a message for a held run goes into it; one it cannot take releases it', async () => {
  for (const takes of [true, false]) {
    const r = rig([], { plan: undefined })
    const calls: string[] = []
    let held = false
    runThread(r.host, r.p, r.t, 'x', false, undefined, () => ({
      handle: {
        done: Promise.resolve(),
        cancel() {},
        held: () => held,
        release: () => void calls.push('release'),
        push: (text: string) => {
          calls.push(text)
          return takes ? () => true : false
        }
      },
      result: new Promise<RunResult>(() => {})
    }))
    const handle = r.host.handles.get('t')!
    r.t.queued = [{ id: 'q', text: 'como está?', time: '', state: 'queued' }]
    handle.release!()
    assert.deepEqual(calls, [], 'not held: the message waits for the next tool')
    held = true
    handle.release!()
    assert.deepEqual(calls, takes ? ['como está?'] : ['como está?', 'release'])
    assert.equal(r.t.queued?.length ?? 0, takes ? 0 : 1)
  }
})

test('a run that starts waiting on background tasks frees the line: pump with the thread still running', async () => {
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', messages: [], threads: [] } as unknown as Project
  const t = {
    id: 't', title: 'Render', agent: 'claude', objective: 'renderizar', model: 'sonnet', effort: 'medium', state: 'queued',
    messages: [], todos: [], steps: [], usage: { input: 0, output: 0, cached: 0, measured: false }
  } as unknown as Thread
  const r = rig([])
  let held = false
  let emit!: (e: import('./adapters/types.ts').AgentEvent) => void
  const states: string[] = []
  r.host.pump = () => states.push(t.state)
  runThread(r.host, p, t, 'x', false, undefined, (_t, _o, onEvent) => {
    emit = onEvent
    return { handle: { done: Promise.resolve(), cancel() {}, held: () => held }, result: new Promise<RunResult>(() => {}) }
  })
  emit({ kind: 'progress', id: 'bg:1', label: 'em segundo plano: render' })
  assert.deepEqual(states, [])
  held = true
  emit({ kind: 'progress', id: 'bg:1', label: 'em segundo plano: render' })
  emit({ kind: 'progress', id: 'bg:2', label: 'em segundo plano: outro' })
  assert.deepEqual(states, ['running'])
})

test('the line moves on even when closing the turn throws', async () => {
  const r = rig([ok('RESUMO: feito', 's1')], { plan: undefined })
  r.host.finished = () => {
    throw new Error('falha ao fechar')
  }
  r.start('X', false)
  await r.settle()
  assert.ok(r.log.includes('pump'))
})

test('with an ended hook, the end of the thread calls it once instead of pumping its project', async () => {
  const r = rig([ok('1. mexer em `a.ts`', 's-plan'), ok('RESUMO: feito', 's-exec')])
  r.host.ended = (t) => void r.log.push(`ended ${t.id}`)
  r.start('PROMPT DE PLANO', false)
  await r.settle()
  // the plan run is not an end: execution follows on the same thread
  assert.deepEqual(r.log.filter((x) => x === 'pump' || x.startsWith('ended')), ['ended t'])
})

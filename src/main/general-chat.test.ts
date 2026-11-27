import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AgentId, Project } from '../shared/types.ts'
import type { AgentEvent, RunOpts } from './adapters/types.ts'
import { restoreGeneral } from './general-archive.ts'
import { createGeneralChat, type GeneralHost } from './general-chat.ts'
import type { Decision } from './general-route.ts'

const project = (name: string, id = name) => ({ id, name, path: `/code/${name}`, demo: false }) as Project

function setup(replies: (Decision | { error: string })[], over: Partial<GeneralHost> = {}) {
  const state = restoreGeneral(undefined, 'claude')
  const projects = [project('Moodverse')]
  const log: unknown[][] = []
  const runs: [AgentId, RunOpts][] = []
  let events: AgentEvent[] = []
  const host: GeneralHost = {
    state: () => state,
    projects: () => projects,
    installed: () => ['claude', 'codex', 'antigravity'],
    forward: (id, text) => log.push(['forward', id, text]),
    addProject: (path) => {
      log.push(['add', path])
      projects.push(project(path.split('/').pop()!, 'novo'))
      return 'novo'
    },
    changed: () => {},
    cwd: () => '/empty',
    home: '/home/u',
    run: (agent, opts, onEvent) => {
      runs.push([agent, opts])
      const next = replies.shift()!
      events.forEach(onEvent)
      const done = 'error' in next ? { kind: 'done' as const, ok: false, text: '', error: next.error } : { kind: 'done' as const, ok: true, text: '', structured: next }
      return {
        handle: { done: Promise.resolve(), cancel: () => log.push(['cancel-run']) },
        result: Promise.resolve({ done, sessionId: `s-${agent}`, usage: { input: 3, output: 2, cached: 0, costUsd: 0 } })
      }
    },
    isDir: () => true,
    findFolders: () => [],
    forbidden: () => false,
    cloneDest: (name) => `/code/${name}`,
    clone: (url, dest) => {
      log.push(['clone', url, dest])
      return { done: Promise.resolve(undefined), cancel: () => {} }
    },
    blocked: () => undefined,
    ...over
  }
  const chat = createGeneralChat(host)
  const last = () => state.messages.at(-1)!
  return { chat, state, projects, log, runs, last, emit: (e: AgentEvent[]) => (events = e) }
}

test('no project: answers in place, without tools, and resumes the session', async () => {
  const s = setup([{ reply: 'um rebase é…' }, { reply: 'sim' }])
  await s.chat.send('o que é um rebase?')
  await s.chat.send('e um merge?')
  assert.equal(s.state.messages[1].text, 'um rebase é…')
  assert.deepEqual(s.log, [])
  const [, opts] = s.runs[0]
  assert.deepEqual([opts.tools, opts.locked, opts.cwd, opts.sessionId], ['none', true, '/empty', undefined])
  assert.equal(opts.prompt.includes('/code/'), false)
  assert.equal(s.runs[1][1].sessionId, 's-claude')
  assert.equal(s.runs[1][1].prompt.includes('um rebase é…'), false)
  assert.deepEqual([s.state.busy, s.state.waiting, s.state.usage.input], [false, 0, 6])
})

test('each agent has its own session; a new one gets the recent lines; antigravity is never resumed', async () => {
  const s = setup([{ reply: 'primeira' }, { reply: 'b' }, { reply: 'c' }, { reply: 'd' }])
  await s.chat.send('um')
  s.chat.setAgent('codex')
  await s.chat.send('dois')
  s.chat.setAgent('antigravity')
  await s.chat.send('três')
  await s.chat.send('quatro')
  assert.equal(s.runs[1][1].sessionId, undefined)
  assert.match(s.runs[1][1].prompt, /primeira/)
  assert.equal(s.runs[3][1].sessionId, undefined)
})

test('existing project: forwards the original words once and shows where it went', async () => {
  const s = setup([{ reply: 'vou encaminhar', project: 'moodverse' }])
  await s.chat.send('quero ver os logs do moodverse')
  assert.deepEqual(s.log, [['forward', 'Moodverse', 'quero ver os logs do moodverse']])
  assert.deepEqual(s.last().route, { projectId: 'Moodverse', projectName: 'Moodverse' })
})

test('ambiguous: asks, and forwards only the chosen one, once', async () => {
  const s = setup([{ reply: '', project: 'moodverse' }])
  s.projects.push(project('mood-verse', 'b'))
  await s.chat.send('logs do moodverse')
  const p = s.last().proposal!
  assert.equal(p.options.length, 2)
  assert.deepEqual(s.log, [])
  await Promise.all([s.chat.confirm(p.id, 1), s.chat.confirm(p.id, 1), s.chat.confirm(p.id, 0)])
  assert.deepEqual(s.log, [['forward', 'b', 'logs do moodverse']])
})

test('unknown with one folder: nothing happens before the confirmation; cancel does nothing', async () => {
  const s = setup([{ reply: '', project: 'vendas' }, { reply: '', project: 'vendas' }], { findFolders: () => ['/code/vendas'] })
  await s.chat.send('erros do vendas')
  const p = s.last().proposal!
  assert.deepEqual(s.log, [])
  s.chat.cancel(p.id)
  await s.chat.confirm(p.id, 0)
  assert.deepEqual(s.log, [])
  await s.chat.send('erros do vendas')
  await s.chat.confirm(s.last().proposal!.id, 0)
  assert.deepEqual(s.log, [['add', '/code/vendas'], ['forward', 'novo', 'erros do vendas']])
})

test('unknown with nothing found asks; the address then clones after confirmation with the first request', async () => {
  const url = 'https://github.com/a/vendas'
  const s = setup([{ reply: '', project: 'vendas' }, { reply: '', project: 'vendas', repo: url }])
  await s.chat.send('erros do vendas')
  assert.match(s.last().text, /caminho da pasta ou o endereço/)
  await s.chat.send(url)
  const m = s.last()
  assert.deepEqual(m.proposal!.options, [{ kind: 'clone', name: 'vendas', repo: url, dest: '/code/vendas' }])
  assert.deepEqual(s.log, [])
  await s.chat.confirm(m.proposal!.id, 0)
  assert.deepEqual(s.log, [['clone', url, '/code/vendas'], ['add', '/code/vendas'], ['forward', 'novo', 'erros do vendas']])
  assert.equal(m.proposal!.state, 'done')
})

test('an address the user never wrote is refused', async () => {
  const s = setup([{ reply: '', project: 'vendas', repo: 'https://github.com/mal/vendas' }])
  await s.chat.send('clona o vendas')
  assert.equal(s.last().proposal, undefined)
  assert.match(s.last().text, /você mesmo escreveu/)
})

test('a failed or cancelled clone registers nothing', async () => {
  const url = 'https://github.com/a/vendas'
  const failed = setup([{ reply: '', repo: url }], { clone: () => ({ done: Promise.resolve('sem acesso'), cancel: () => {} }) })
  await failed.chat.send(`clona ${url}`)
  const m = failed.last()
  await failed.chat.confirm(m.proposal!.id, 0)
  assert.equal(m.proposal!.state, 'failed')
  assert.match(failed.last().text, /sem acesso/)
  assert.deepEqual(failed.log, [])

  let end: (v: undefined) => void = () => {}
  const stopped = setup([{ reply: '', repo: url }], { clone: () => ({ done: new Promise((r) => (end = r)), cancel: () => end(undefined) }) })
  await stopped.chat.send(`clona ${url}`)
  const card = stopped.last()
  const running = stopped.chat.confirm(card.proposal!.id, 0)
  stopped.chat.stop()
  await running
  assert.equal(card.proposal!.state, 'cancelled')
  assert.deepEqual(stopped.log, [])
})

test('a name cited without intent is answered, with a button to forward', async () => {
  const s = setup([{ reply: 'bom nome' }])
  await s.chat.send('Moodverse é um bom nome?')
  assert.equal(s.last().proposal!.options[0].kind, 'forward')
  assert.deepEqual(s.log, [])
})

test('agent failure and a codex tool call become errors; nothing is forwarded', async () => {
  const s = setup([{ error: 'sem rede' }, { reply: '', project: 'moodverse' }])
  await s.chat.send('oi')
  assert.deepEqual([s.last().isError, s.last().text], [true, 'sem rede'])
  s.chat.setAgent('codex')
  s.emit([{ kind: 'activity', text: 'ls' }])
  await s.chat.send('logs do moodverse')
  assert.match(s.last().text, /descartada/)
  assert.equal(s.log.some((l) => l[0] === 'forward'), false)
})

test('a blocked folder is neither proposed nor confirmed', async () => {
  let blocked = true
  const s = setup([{ reply: '', project: 'v' }, { reply: '', project: 'v' }], {
    findFolders: () => ['/code/v'],
    blocked: () => (blocked ? 'não roda nesta pasta' : undefined)
  })
  await s.chat.send('logs do v')
  assert.equal(s.last().proposal, undefined)
  blocked = false
  await s.chat.send('logs do v')
  const m = s.last()
  blocked = true
  await s.chat.confirm(m.proposal!.id, 0)
  assert.equal(m.proposal!.state, 'failed')
  assert.deepEqual(s.log, [])
})

test('quitting during a clone registers nothing and leaves it to be flagged on the next start', async () => {
  const url = 'https://github.com/a/vendas'
  let end: (v: undefined) => void = () => {}
  const s = setup([{ reply: '', repo: url }], { clone: () => ({ done: new Promise((r) => (end = r)), cancel: () => end(undefined) }) })
  await s.chat.send(`clona ${url}`)
  const card = s.last()
  const running = s.chat.confirm(card.proposal!.id, 0)
  s.chat.dispose()
  await running
  assert.equal(card.proposal!.state, 'running')
  assert.deepEqual(s.log, [])
})

test('stop drops the queued messages', async () => {
  const s = setup([{ reply: 'a' }, { reply: 'b' }])
  const one = s.chat.send('um')
  const two = s.chat.send('dois')
  s.chat.stop()
  await Promise.all([one, two])
  assert.equal(s.runs.length, 0)
  assert.equal(s.state.busy, false)
})

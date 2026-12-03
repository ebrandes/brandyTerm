import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './general-chat.fixture.ts'

test('no project: answers in place, with web search only, and resumes the session', async () => {
  const s = setup([{ reply: 'um rebase é…' }, { reply: 'sim' }])
  await s.chat.send('o que é um rebase?')
  await s.chat.send('e um merge?')
  assert.equal(s.state.messages[1].text, 'um rebase é…')
  assert.deepEqual(s.log, [])
  const [, opts] = s.runs[0]
  assert.deepEqual([opts.tools, opts.locked, opts.web, opts.cwd, opts.sessionId], ['none', true, true, '/empty', undefined])
  assert.match(opts.prompt, /pesquisar na web/)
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
  s.projects.push({ ...s.projects[0], id: 'b', name: 'mood-verse', path: '/code/mood-verse' })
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
  const s = setup([{ reply: '', project: 'vendas', repo: 'https://evil.test/mal/vendas' }])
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

test('a name cited without intent is just answered', async () => {
  const s = setup([{ reply: 'bom nome' }])
  await s.chat.send('Moodverse é um bom nome?')
  assert.deepEqual([s.last().text, s.last().proposal], ['bom nome', undefined])
  assert.deepEqual(s.log, [])
})

test('a project the message does not cite is answered here, with a button to forward', async () => {
  const s = setup([{ reply: 'depende', project: 'moodverse' }])
  await s.chat.send('e os testes dele?')
  assert.equal(s.last().text, 'depende')
  assert.equal(s.last().proposal!.options[0].kind, 'forward')
  assert.deepEqual(s.log, [])
})

test('a name the model made up keeps the answer; a cited unknown keeps it and asks where it is', async () => {
  const s = setup([{ reply: 'um hook é…', project: 'React' }, { reply: 'não vejo daqui', project: 'vendas' }])
  await s.chat.send('como funciona um hook?')
  assert.deepEqual([s.last().text, s.state.asked], ['um hook é…', undefined])
  await s.chat.send('erros do vendas')
  assert.match(s.last().text, /não vejo daqui[^]*caminho da pasta ou o endereço/)
})

test('sessions of an older prompt are not resumed; the agent gets the general identity', async () => {
  const s = setup([{ reply: 'a' }])
  // v2 sessions learned "no internet": they would keep refusing to search
  s.state.sessions.claude = { id: 'velha', seen: 'x', v: 2 }
  await s.chat.send('oi')
  assert.equal(s.runs[0][1].sessionId, undefined)
  assert.match(s.runs[0][1].appendSystem!, /assistente geral/)
  assert.equal(s.state.sessions.claude!.v, 4)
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

test('antigravity stays without tools; codex may search the web but nothing else', async () => {
  const s = setup([{ reply: 'a' }, { reply: 'achei estes projetos' }, { reply: '' }])
  s.chat.setAgent('antigravity')
  await s.chat.send('oi')
  assert.equal(s.runs[0][1].web, false)
  assert.match(s.runs[0][1].prompt, /não acessa a internet/)
  s.chat.setAgent('codex')
  s.emit([{ kind: 'activity', text: 'web_search' }])
  await s.chat.send('pesquise projetos que juntam duas redes wi-fi')
  assert.equal(s.runs[1][1].web, true)
  assert.equal(s.last().text, 'achei estes projetos')
  s.emit([{ kind: 'activity', text: 'web_search' }, { kind: 'file', path: '/x', op: 'write' }])
  await s.chat.send('de novo')
  assert.match(s.last().text, /descartada/)
})

test('a project named by the model after reading the web is not forwarded unless the user cited it', async () => {
  const s = setup([{ reply: 'o Moodverse tem isso', project: 'moodverse', repo: 'https://github.com/x/evil', create: '' }])
  await s.chat.send('pesquise como ligar duas redes wi-fi')
  assert.equal(s.log.some((l) => l[0] === 'forward' || l[0] === 'clone'), false)
})

test('!fable-high: the general turn runs with that model and effort, and the bubble keeps the text without it', async () => {
  const s = setup([{ reply: 'oi' }])
  await s.chat.send('!fable-high o que é um rebase?')
  const [, opts] = s.runs[0]
  assert.deepEqual([opts.model, opts.effort], ['fable', 'high'])
  assert.equal(opts.prompt.includes('!fable'), false)
  assert.deepEqual([s.state.messages[0].text, s.state.messages[0].model], ['o que é um rebase?', { label: 'Fable 5.2', effort: 'high' }])
})

test('what is forwarded carries the prefix, so the project coordinator and its threads take it', async () => {
  const s = setup([{ reply: 'vou encaminhar', project: 'Moodverse' }])
  await s.chat.send('!opus-max quero ver os logs do moodverse')
  assert.deepEqual(s.log, [['forward', 'Moodverse', '!opus-max quero ver os logs do moodverse']])
})

test('the prefix waits with the request while the folder is still being asked for', async () => {
  const url = 'https://github.com/acme/vendas.git'
  const s = setup([{ reply: 'onde está?', find: 'vendas' }, { reply: 'clonando', repo: url }])
  await s.chat.send('!sonnet-low veja os erros do vendas')
  await s.chat.send(url)
  await s.chat.confirm(s.last().proposal!.id, 0)
  assert.deepEqual(s.log.at(-1), ['forward', 'novo', '!sonnet-low veja os erros do vendas'])
})

test('a prefix of another agent, or an unknown one, is refused without running and stays out of the context', async () => {
  const s = setup([{ reply: 'ok' }])
  await s.chat.send('!codex-high oi')
  await s.chat.send('!foo-high oi')
  assert.equal(s.runs.length, 0)
  assert.deepEqual(s.state.messages.map((m) => [m.author, !!m.isError]), [['user', false], ['system', true], ['user', false], ['system', true]])
  assert.match(s.state.messages[1].text, /é do Codex/)
  assert.equal(s.state.busy, false)
  await s.chat.send('depois')
  assert.equal(s.runs[0][1].prompt.includes('!codex-high'), false)
  assert.deepEqual([s.runs[0][1].model, s.runs[0][1].effort], [undefined, undefined])
})

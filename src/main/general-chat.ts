// The general chat's turns and proposals. The agent only answers with a decision; anything that
// creates, clones, registers or opens a folder waits for the user's click, with values kept here.
// Its only tools are web search and reading pages (Claude and Codex): nothing on this computer.
// Looking for a repository by name is the app's own fixed gh query, not a tool of the agent.
import { randomUUID } from 'node:crypto'
import type { GeneralChatState, GeneralMessage, GeneralOption, GeneralProposal } from '../shared/general-chat.ts'
import { AUTOCOMPACT } from '../shared/context-limit.ts'
import { carry, generalPrefix, threadModel, type ModelPick } from '../shared/model-prefix.ts'
import type { AgentId, Project } from '../shared/types.ts'
import type { AgentEvent, RunHandle, RunOpts } from './adapters/types.ts'
import type { CloneRun } from './general-actions.ts'
import { DECISION_SCHEMA, decisionPrompt, GENERAL_SYSTEM, PROMPT_VERSION } from './general-prompt.ts'
import { basename } from 'node:path'
import { lookFor, workFor } from './general-find.ts'
import type { RepoSearch } from './general-repos.ts'
import { decideRoute, eligible, onlyLocator, parseDecision, pathsIn, type Decision, type RepoQuery } from './general-route.ts'
import type { RunResult } from './run.ts'

export interface GeneralHost {
  state(): GeneralChatState
  projects(): Project[]
  installed(): AgentId[]
  /** the same flow as the user writing to that project's coordinator */
  forward(projectId: string, text: string): void
  addProject(path: string): string
  /** saves and shows the state, after moving old messages to the archive */
  changed(): void
  /** an empty folder where the agent runs */
  cwd(): string
  home: string
  run(agent: AgentId, opts: RunOpts, onEvent: (e: AgentEvent) => void): { handle: RunHandle; result: Promise<RunResult> }
  isDir(path: string): boolean
  findFolders(name: string): string[]
  /** repositories on GitHub called like this, from the user's own gh */
  findRepos(query: RepoQuery): Promise<RepoSearch>
  /** a folder that may not be searched, opened or cloned into */
  forbidden(path: string): boolean
  cloneDest(name: string): string
  /** may this folder become a new project? */
  checkCreate(path: string): { path: string; exists: boolean } | { error: string }
  createFolder(path: string): { path: string } | { error: string }
  clone(url: string, dest: string): CloneRun
  /** why this agent must not get this folder */
  blocked(agent: AgentId, path: string): string | undefined
}

/** agents whose general chat may search the web; antigravity stays without tools */
export const webAgent = (agent: AgentId): boolean => agent === 'claude' || agent === 'codex'

/** the single place that says how the general chat runs an agent: web only, no project folder */
export function generalRunOpts(cwd: string, prompt: string, sessionId?: string, web = false, pick?: ModelPick): RunOpts {
  const chosen = pick && { model: threadModel(pick), effort: pick.effort }
  return { cwd, prompt, sessionId, tools: 'none', locked: true, web, ...chosen, schema: DECISION_SCHEMA, appendSystem: GENERAL_SYSTEM, autocompact: AUTOCOMPACT, tag: { kind: 'general' } }
}

/** codex reports every tool call as activity; only its web search is allowed here */
const leaks = (e: AgentEvent, web: boolean): boolean =>
  e.kind === 'file' || (e.kind === 'activity' && !(web && e.text === 'web_search'))

export function createGeneralChat(host: GeneralHost) {
  let queue: Promise<void> = Promise.resolve()
  let generation = 0
  let disposed = false
  let current: RunHandle | undefined
  const clones = new Map<string, CloneRun>()
  const unanswered = new Set<string>()

  const say = (text: string, extra: Partial<GeneralMessage> = {}) => {
    const m: GeneralMessage = { id: randomUUID(), author: 'coordinator', time: new Date().toISOString(), text, ...extra }
    host.state().messages.push(m)
    return m
  }
  const fail = (text: string) => say(text, { author: 'system', isError: true })
  const proposal = (options: GeneralOption[], request: string): GeneralProposal => ({ id: randomUUID(), options, request, state: 'pending' })
  const forwardOption = (p: Project): GeneralOption => ({ kind: 'forward', name: p.name, projectId: p.id })

  /** sends the request to the coordinator; the message becomes the card that says where it went */
  function deliver(p: Project, request: string): { projectId: string; projectName: string } | undefined {
    if (!p.path || !host.isDir(p.path)) {
      fail(`A pasta do projeto ${p.name} não existe mais: ${p.path}`)
      return undefined
    }
    host.forward(p.id, request)
    return { projectId: p.id, projectName: p.name }
  }

  /** the agent's answer is never thrown away: what the app has to say goes after it */
  const withReply = (d: Decision, note: string) => [d.reply, note].filter(Boolean).join('\n\n')

  /** the folder comes from what the user wrote, or the usual place; nothing is made before the click */
  function proposeNew(name: string, d: Decision, text: string, agent: AgentId): GeneralMessage {
    const written = pathsIn(text, host.home)[0]
    // a name with separators would let the model pick the folder
    if (!written && !/^(?!\.)[^\\/:*?"<>|\x00-\x1f]+$/.test(name)) return fail('Informe o caminho completo da pasta do projeto novo.')
    const dest = written ?? host.cloneDest(name)
    const why = host.blocked(agent, dest)
    if (why) return fail(why)
    const ok = host.checkCreate(dest)
    if ('error' in ok) return fail(ok.error)
    const option: GeneralOption = { kind: 'create', name: basename(ok.path), path: ok.path, exists: ok.exists }
    return say(d.reply || 'Posso criar o projeto:', { agent, proposal: proposal([option], '') })
  }

  /** a name that is not registered: offers what was found for it, or asks where it is */
  async function unregistered(q: RepoQuery, d: Decision, text: string, request: string, asked: string | undefined, agent: AgentId, mine: number, tag: (t: string) => string): Promise<void> {
    const found = await lookFor(host, q, agent, d.project ? text : undefined)
    // stopped while GitHub was being searched
    if (mine !== generation) return
    const g = host.state()
    const work = workFor(q.name, request, asked)
    if ('blocked' in found) fail(found.blocked)
    else if ('options' in found) say(withReply(d, found.intro), { agent, proposal: proposal(found.options, tag(work)) })
    else {
      g.asked = tag(work || request)
      const note = [`Não achei ${q.name} nos projetos cadastrados nem nas pastas de projetos.`, found.why, 'Informe o caminho da pasta ou o endereço do repositório git.']
      say(withReply(d, note.filter(Boolean).join(' ')), { agent })
    }
  }

  async function apply(d: Decision, msg: GeneralMessage, userTexts: string[], agent: AgentId, waiting: string | undefined, mine: number, pick?: ModelPick): Promise<void> {
    const g = host.state()
    const { asked, tag } = carry(waiting, pick)
    const request = asked && onlyLocator(msg.text) ? asked : msg.text
    const route = decideRoute(d, userTexts, host.projects())
    if (route.kind === 'answer') {
      const options = route.suggest.map(forwardOption)
      // a plain answer in between keeps the earlier question open
      g.asked = waiting
      const text = route.taken ? withReply(d, `Já existe um projeto chamado ${route.taken}.`) : d.reply
      say(text, { agent, ...(options.length ? { proposal: proposal(options, tag(request)) } : {}) })
    } else if (route.kind === 'create') proposeNew(route.name, d, msg.text, agent)
    else if (route.kind === 'forward') {
      const to = deliver(route.project, tag(request))
      if (to) say(d.reply, { agent, route: to })
    } else if (route.kind === 'ambiguous') {
      say('Mais de um projeto corresponde. Para qual encaminho?', { agent, proposal: proposal(route.projects.map(forwardOption), tag(request)) })
    } else if (route.kind === 'open') {
      const { id, name } = route.project
      say(withReply(d, `${name} já está no app.`), { agent, route: { projectId: id, projectName: name, action: 'opened' } })
    } else if (route.kind === 'find') {
      await unregistered({ name: route.name, ...(route.owner ? { owner: route.owner } : {}) }, d, msg.text, request, asked, agent, mine, tag)
    } else if (route.refused) {
      g.asked = tag(request)
      say('Só clono um endereço que você mesmo escreveu (https://, ssh:// ou git@host:org/repo). Cole o endereço do repositório.', { agent })
    } else if (!route.repo) {
      await unregistered({ name: route.name }, d, msg.text, request, asked, agent, mine, tag)
    } else {
      const dest = host.cloneDest(route.name)
      const why = host.blocked(agent, dest)
      if (why) fail(why)
      else {
        say(`${route.name} não está cadastrado. Posso clonar e cadastrar como projeto:`, {
          agent,
          proposal: proposal([{ kind: 'clone', name: route.name, repo: route.repo, dest }], tag(workFor(route.name, request, asked)))
        })
      }
    }
  }

  async function turn(msg: GeneralMessage, mine: number, pick?: ModelPick): Promise<void> {
    if (mine !== generation) return
    const g = host.state()
    const agent = g.agent
    if (!host.installed().includes(agent)) {
      fail('Este agente não está disponível nesta máquina. Escolha outro.')
      return
    }
    // agy runs in a new folder every time, so it is not resumed: it gets the recent lines instead
    const saved = agent === 'antigravity' ? undefined : g.sessions[agent]
    const session = saved?.v === PROMPT_VERSION ? saved : undefined
    const past = g.messages.filter((m) => m !== msg && !unanswered.has(m.id))
    const seen = session ? past.findIndex((m) => m.id === session.seen) : -1
    const web = webAgent(agent)
    const prompt = decisionPrompt(msg.text, past.slice(seen + 1), eligible(host.projects()).map((p) => p.name), web)
    const upTo = g.messages.indexOf(msg)
    const userTexts = g.messages.filter((m, i) => m.author === 'user' && i <= upTo).map((m) => m.text)

    let leaked = false
    const run = host.run(agent, generalRunOpts(host.cwd(), prompt, session?.id, web, pick), (e) => {
      // codex only reports activity for tool calls: if the lock ever fails, the answer is thrown away
      if (agent !== 'codex' || !leaks(e, web)) return
      leaked = true
      queueMicrotask(() => current?.cancel())
    })
    current = run.handle
    const r = await run.result
    current = undefined
    if (r.usage.input || r.usage.output) {
      g.usage.input += r.usage.input
      g.usage.output += r.usage.output
      g.usage.cached += r.usage.cached
      if (r.usage.costUsd) g.usage.costUsd = (g.usage.costUsd ?? 0) + r.usage.costUsd
      g.usage.measured = true
    }
    if (mine !== generation) return
    if (leaked || !r.done?.ok) {
      delete g.sessions[agent]
      fail(leaked ? 'O agente tentou usar uma ferramenta além da pesquisa na web no chat geral; a resposta foi descartada.' : r.done?.error || 'O agente terminou sem responder.')
      return
    }
    const asked = g.asked
    g.asked = undefined
    await apply(parseDecision(r.done.structured, r.done.text), msg, userTexts, agent, asked, mine, pick)
    if (mine !== generation) return
    const last = g.messages.filter((m) => !unanswered.has(m.id)).at(-1)
    if (r.sessionId && agent !== 'antigravity' && last) g.sessions[agent] = { id: r.sessionId, seen: last.id, v: PROMPT_VERSION }
  }

  function send(text: string): Promise<void> {
    const g = host.state()
    text = text.trim()
    if (!text) return queue
    const prefix = generalPrefix(text, g.agent)
    const pick = prefix.kind === 'pick' ? prefix.pick : undefined
    const msg: GeneralMessage = { id: randomUUID(), author: 'user', time: new Date().toISOString(), text: prefix.kind === 'pick' ? prefix.text : text }
    if (pick) msg.model = { label: pick.label, effort: pick.effort }
    g.messages.push(msg)
    unanswered.add(msg.id)
    // an invalid prefix runs nothing, and neither it nor the error goes into the agent's context
    if (prefix.kind === 'error') {
      unanswered.add(fail(prefix.message).id)
      host.changed()
      return queue
    }
    g.waiting++
    g.busy = true
    host.changed()
    const mine = generation
    queue = queue.then(async () => {
      unanswered.delete(msg.id)
      try {
        await turn(msg, mine, pick)
      } catch (e) {
        fail(`Falha no chat geral: ${e instanceof Error ? e.message : String(e)}`)
      }
      if (disposed) return
      g.waiting = Math.max(0, g.waiting - 1)
      g.busy = g.waiting > 0
      host.changed()
    })
    return queue
  }

  const find = (proposalId: string) => host.state().messages.find((m) => m.proposal?.id === proposalId)

  /** the folder to register, after cloning when that is the option; undefined when it may not go on */
  async function prepare(p: GeneralProposal, o: Extract<GeneralOption, { kind: 'open' | 'clone' }>): Promise<string | undefined> {
    const dir = o.kind === 'open' ? o.path : o.dest
    const why = host.blocked(host.state().agent, dir) ?? (o.kind === 'open' && !host.isDir(dir) ? `A pasta não existe mais: ${dir}` : undefined)
    if (why) {
      p.state = 'failed'
      fail(why)
      return undefined
    }
    if (o.kind === 'open') return dir
    const clone = host.clone(o.repo, o.dest)
    clones.set(p.id, clone)
    host.changed()
    const error = await clone.done
    clones.delete(p.id)
    // cancelled while git was finishing: nothing is registered
    if (disposed || (p.state as GeneralProposal['state']) === 'cancelled') return undefined
    if (error) {
      p.state = 'failed'
      fail(`Não consegui clonar ${o.repo}: ${error}`)
      return undefined
    }
    return dir
  }

  /** makes the folder and registers it; there is no request to forward */
  function createNew(m: GeneralMessage, p: GeneralProposal, o: Extract<GeneralOption, { kind: 'create' }>): void {
    const why = host.blocked(host.state().agent, o.path)
    const made = why ? { error: why } : host.createFolder(o.path)
    if ('error' in made) {
      p.state = 'failed'
      fail(made.error)
      return
    }
    const id = host.addProject(made.path)
    const project = host.projects().find((x) => x.id === id)
    if (!project) throw new Error('o projeto não foi cadastrado')
    project.archivedAt = undefined
    m.route = { projectId: id, projectName: project.name, created: true }
    p.state = 'done'
  }

  async function confirm(proposalId: string, index: number): Promise<void> {
    const m = find(proposalId)
    const p = m?.proposal
    const o = p?.options[index]
    if (!m || !p || !o || p.state !== 'pending') return
    // taken before anything runs, so a second click finds nothing to do
    p.state = 'running'
    try {
      if (o.kind === 'create') return createNew(m, p, o)
      let id: string
      if (o.kind === 'forward') id = o.projectId
      else {
        const dir = await prepare(p, o)
        if (!dir) return
        id = host.addProject(dir)
      }
      const project = host.projects().find((x) => x.id === id)
      // the user just asked to open it again
      if (project && o.kind !== 'forward') project.archivedAt = undefined
      if (!project || !eligible([project]).length) {
        p.state = 'failed'
        fail('Esse projeto não está mais disponível.')
        return
      }
      // only the project was asked for: its coordinator gets no message
      const to = p.request
        ? deliver(project, p.request)
        : { projectId: project.id, projectName: project.name, action: o.kind === 'clone' ? ('cloned' as const) : ('opened' as const) }
      p.state = to ? 'done' : 'failed'
      if (to) m.route = to
    } catch (e) {
      p.state = 'failed'
      fail(`Não consegui concluir: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      host.changed()
    }
  }

  function cancel(proposalId: string): void {
    const p = find(proposalId)?.proposal
    if (!p || (p.state !== 'pending' && !clones.has(proposalId))) return
    p.state = 'cancelled'
    clones.get(proposalId)?.cancel()
    host.changed()
  }

  /** stops the answer being written, drops the queued ones and any clone */
  function stop(): void {
    const g = host.state()
    for (const id of [...clones.keys()]) cancel(id)
    if (!g.waiting) return
    generation++
    current?.cancel()
    say('Parado.', { author: 'system' })
    host.changed()
  }

  /** the app is quitting: ends what runs and saves nothing new, so the next start says it was interrupted */
  function dispose(): void {
    disposed = true
    generation++
    current?.cancel()
    for (const clone of clones.values()) clone.cancel()
  }

  function setAgent(agent: AgentId): void {
    if (!host.installed().includes(agent)) return
    host.state().agent = agent
    host.changed()
  }

  return { send, confirm, cancel, stop, setAgent, dispose }
}

export type GeneralChatService = ReturnType<typeof createGeneralChat>

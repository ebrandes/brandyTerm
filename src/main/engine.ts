import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import type { AgentId, AppState, ApprovalDecision, Attachment, Message, Project, SlashCommand, Thread } from '../shared/types.ts'
import { MAX_ACTIVE_THREADS } from '../shared/types.ts'
import { pumpThreads } from './thread-pump.ts'
import type { RunHandle } from './adapters/types.ts'
import { addUsage, runOnce } from './run.ts'
import { firstPrompt } from './phases.ts'
import { runThread } from './thread-run.ts'
import { deliverToThread } from './thread-queue.ts'
import { blockedBy, resetPeers, wakeIdle } from './thread-peer.ts'
import { enqueueMessage, holdAll } from './message-queue.ts'
import { chainJob } from './coordinator-queue.ts'
import { CANCELLED, CoordinatorRuns, coordinatorFailed } from './coordinator-cancel.ts'
import { maybeSynthesize, reportDirect } from './synthesis.ts'
import { ThreadApprovals } from './approvals.ts'
import { stableBlock } from './memory.ts'
import { coordinatorContext, holdStable, knowSession, rotateSession, stableChanged } from './coordinator-memory.ts'
import { prefixProblem, readBatch } from './coordinator-pick.ts'
import { threadProblem } from './thread-pick.ts'
import { unlistedPrefix, withPicks } from '../shared/model-support.ts'
import { coordinatorRunOpts } from './coordinator-run.ts'
import type { ModelPick } from '../shared/model-prefix.ts'
import { applyPlan, lastProposal } from './coordinator-turn.ts'
import { pruneAnsweredAsks } from './coordinator-asks.ts'
import { turnHost } from './coordinator-turn-host.ts'
import { ADAPTERS } from './adapters/index.ts'
import { withLatest, type LatestVersions } from './agent-latest.ts'
import type { AgentActionReport } from '../shared/agent-actions.ts'
import { agentsCacheFile, saveAgentsCache, startWithCache } from './agents-cache.ts'
import { restoreProjects } from './restore.ts'
import { archiveDirFor, archiveProjects } from './archive.ts'
import { loadGeneral } from './general-archive.ts'
import { appSettings, loadSettings } from './settings.ts'
import { removeProjectAttachments } from './attachments.ts'
import { discoverCommands, parseSlash } from './commands.ts'
import { runSlash } from './slash.ts'
import {
  buildPlanPrompt,
  parsePlan,
  type PlannedTask
} from './coordinator.ts'
import { createReporter } from './thread-report-host.ts'
import { concludeThread } from './thread-conclude.ts'
import { createManager, type ManageEvent } from './thread-manager.ts'
import { askManager } from './thread-manager-model.ts'
import { demoProjects } from './demo.ts'
import { newThread } from './new-thread.ts'
import { newProject } from './project-actions.ts'
import { canRetire, retire } from '../shared/thread-retire.ts'
import { isStaleAnswer } from '../shared/ask-question.ts'
import { discoverPlugins } from './plugins.ts'
import { loadUserPlugins, userPluginDirs, userPluginsState } from './user-plugins.ts'
import { ProcessManager } from './processes.ts'
import type { JsonStore } from './store.ts'

const TERMINAL = new Set(['done', 'failed', 'cancelled', 'interrupted'])

export class Engine extends EventEmitter {
  state: AppState = { projects: [], agents: [], plugins: [] }
  /** plugin dirs for claude runs in a project: BrandyTerm's own plus the user's plugins turned on for threads */
  pluginsFor(path: string | null): string[] {
    const own = this.state.plugins.flatMap((p) => (p.dir && p.kind !== 'tool' && !p.scanner ? [p.dir] : []))
    return [...own, ...userPluginDirs(path)]
  }
  readonly procs = new ProcessManager()
  readonly handles = new Map<string, RunHandle>()
  private chains = new Map<string, Promise<void>>()
  readonly coord = new CoordinatorRuns()
  readonly approvals = new ThreadApprovals(() => this.touch())
  readonly reporter = createReporter(this, (path) => this.pluginsFor(path))
  readonly manager = createManager(this, { enabled: () => appSettings().threadManager !== false, ask: askManager })

  private store: JsonStore
  private latest: LatestVersions = {}

  constructor(store: JsonStore) {
    super()
    this.store = store
  }

  async init(): Promise<void> {
    const saved = this.store.load()
    this.state.projects = saved ? saved.projects : demoProjects()
    restoreProjects(this.state.projects)
    archiveProjects(this.state.projects, archiveDirFor(this.store.file))
    this.state.settings = loadSettings(this.state.projects)
    this.state.plugins = discoverPlugins()
    loadUserPlugins()
    this.state.userPlugins = userPluginsState()
    // restored before anything saves, so no write drops it
    this.state.general = loadGeneral(saved?.general, archiveDirFor(this.store.file))
    await startWithCache(agentsCacheFile(this.store.file), (cached) => (this.state.agents = withPicks(cached)), () => this.refreshAgents())
    if (!saved?.general) this.state.general.agent = this.installed().keys().next().value ?? 'claude'
    // threads left waiting on each other before the restart get no new event
    for (const p of this.state.projects) this.manager.check(p)
    this.touch()
  }

  async refreshAgents(): Promise<void> {
    this.state.agents = withPicks(withLatest(await Promise.all(Object.values(ADAPTERS).map((a) => a.detect())), this.latest))
    saveAgentsCache(agentsCacheFile(this.store.file), this.state.agents)
    this.touch()
  }

  /** progress for the paired machines: pushed to them, never saved */
  setAgentAction(report: AgentActionReport): void {
    this.state.agentAction = report
    this.emit('change')
  }

  /** the published versions from the last check; agents detected later keep them */
  setLatest(latest: LatestVersions): void {
    this.latest = latest
    this.state.agents = withLatest(this.state.agents, latest)
    this.touch()
  }

  touch(): void {
    for (const p of this.state.projects) pruneAnsweredAsks(p)
    this.emit('change')
    this.store.schedule(() => ({ version: 1, projects: this.state.projects, general: this.state.general }))
  }

  project(id: string): Project | undefined {
    return this.state.projects.find((p) => p.id === id)
  }

  installed(): Map<AgentId, string[]> {
    const m = new Map<AgentId, string[]>()
    for (const a of this.state.agents) if (a.installed) m.set(a.id, ADAPTERS[a.id].models)
    return m
  }

  msg(author: Message['author'], text: string, extra: Partial<Message> = {}): Message {
    return { id: randomUUID(), author, time: new Date().toISOString(), text, ...extra }
  }

  fail(p: Project, text: string, thread?: Thread): void {
    const m = this.msg('system', text, { isError: true })
    ;(thread ? thread.messages : p.messages).push(m)
  }

  // ---- projects -------------------------------------------------------

  addProject(path: string): string {
    const existing = this.state.projects.find((p) => p.path === path)
    if (existing) return existing.id
    const p = newProject(path)
    this.state.projects.push(p)
    this.touch()
    return p.id
  }

  removeProject(id: string): void {
    const p = this.project(id)
    if (!p) return
    for (const t of p.threads) this.handles.get(t.id)?.cancel()
    this.state.projects = this.state.projects.filter((x) => x.id !== id)
    removeProjectAttachments(id)
    this.touch()
  }

  shutdown(): void {
    this.procs.stopAll()
    for (const h of this.handles.values()) h.cancel()
    this.store.flush()
  }

  // ---- processes ------------------------------------------------------

  startProcess(projectId: string, name: string, command: string): void {
    const p = this.project(projectId)
    if (!p || p.demo || !p.path || !command.trim()) return
    const info = this.procs.start(p.path, name, command, () => this.touch())
    p.processes.push(info)
    this.touch()
  }

  stopProcess(projectId: string, processId: string): void {
    this.project(projectId) && this.procs.stop(processId)
  }

  removeProcess(projectId: string, processId: string): void {
    const p = this.project(projectId)
    if (!p) return
    this.procs.stop(processId)
    p.processes = p.processes.filter((x) => x.id !== processId)
    this.touch()
  }

  // ---- messages -------------------------------------------------------

  commands(projectId: string): SlashCommand[] {
    return discoverCommands(this.pluginsFor(this.project(projectId)?.path ?? null), this.project(projectId)?.path ?? null)
  }

  send(projectId: string, text: string, threadId?: string, attachments: Attachment[] = [], answerTo?: string): void {
    const p = this.project(projectId)
    text = text.trim()
    if (!p || (!text && !attachments.length)) return
    // one answer per question: a second card click (here or in the main chat) is dropped
    if (isStaleAnswer(p.threads.find((t) => t.id === threadId), answerTo)) return
    if (p.demo) {
      p.messages.push(this.msg('user', text, { attachments }))
      this.fail(p, 'Este é um projeto de demonstração e não executa nada. Use "Abrir pasta" para trabalhar em um projeto real.')
      this.touch()
      return
    }
    if (!p.path || !existsSync(p.path) || !statSync(p.path).isDirectory()) {
      p.messages.push(this.msg('user', text))
      this.fail(p, `A pasta do projeto não existe mais: ${p.path}`)
      this.touch()
      return
    }
    const slash = parseSlash(text)
    if (slash) return runSlash(this, p, slash, threadId ? p.threads.find((t) => t.id === threadId) : undefined, attachments)
    // an invalid prefix stops here: nothing is asked (the composers refuse it first, keeping the draft)
    const thread = threadId ? p.threads.find((t) => t.id === threadId) : undefined
    // first: a model this computer does not list must not reach the thread, whoever asked
    const gap = unlistedPrefix(text, attachments.length > 0, thread?.agent, this.state.agents)
    const problem = gap ?? (threadId ? thread && threadProblem(thread, text, attachments.length > 0) : prefixProblem(text, attachments.length > 0, this.installed()))
    if (problem) {
      p.messages.push(this.msg('user', text))
      this.fail(p, problem)
      this.touch()
      return
    }
    if (threadId) {
      resetPeers(p, thread)
      this.sendToThread(p, threadId, text, attachments, false, true)
    } else this.sendToCoordinator(p, text, attachments)
  }

  enqueue(p: Project, job: () => Promise<void>): void {
    chainJob({
      chains: this.chains,
      fail: (q, text) => this.fail(q, text),
      touch: () => this.touch(),
      deliver: (q, items) => {
        if (this.project(q.id)) this.deliverToCoordinator(q, items)
      }
    }, p, () => (this.coord.begin(p.id), job()))
  }

  coordAgent(p: Project): AgentId | undefined {
    const inst = this.installed()
    if (p.coordinator.agent && inst.has(p.coordinator.agent)) return p.coordinator.agent
    return (['claude', 'codex'] as AgentId[]).find((a) => inst.has(a))
  }

  async askCoordinator(p: Project, prompt: string, attachments?: Attachment[], pick?: ModelPick): Promise<{ plan: ReturnType<typeof parsePlan> } | { error: string }> {
    const agent = this.coordAgent(p)
    if (!agent) return { error: 'Nenhum agente instalado para ser o coordenador (precisa de Claude ou Codex).' }
    if (p.coordinator.agent !== agent) p.coordinator = { agent, usage: p.coordinator.usage, turns: 1 }
    const { handle, result } = runOnce(ADAPTERS[agent], coordinatorRunOpts(p, agent, prompt, attachments, pick))
    this.coord.track(p.id, handle)
    const r = await result.finally(() => this.coord.release(p.id, handle))
    if (r.sessionId) p.coordinator.sessionId = r.sessionId
    knowSession(p)
    // the CLI reports the model's 1M window; the coordinator is held to coordinatorContextLimit
    if (r.context) p.coordinator.context = coordinatorContext(r.context, p.coordinator.context)
    addUsage(p.coordinator.usage, r.usage)
    if (this.coord.stopped(p.id)) return { error: CANCELLED }
    if (!r.done?.ok) return { error: `${agent}: ${r.done?.error ?? 'sem resposta'}` }
    return { plan: parsePlan(r.done.structured, r.done.text, this.installed()) }
  }

  /** while the coordinator is busy the message waits in line, outside the chat */
  sendToCoordinator(p: Project, text: string, atts: Attachment[]): void {
    if (!p.busy) return this.deliverToCoordinator(p, [{ text, attachments: atts }])
    enqueueMessage(p, { text, attachments: atts })
    this.touch()
  }

  /** one coordinator turn for what the user sent; each message stays its own chat entry */
  private deliverToCoordinator(p: Project, items: { text: string; attachments?: Attachment[] }[]): void {
    const proposal = lastProposal(p)
    const { said: kept, pick, route, asked } = readBatch(items, this.coordAgent(p))
    const said = items.map((m, i) => this.msg('user', kept[i].text, { model: kept[i].model, attachments: m.attachments?.length ? m.attachments : undefined }))
    p.messages.push(...said)
    const atts = items.flatMap((m) => m.attachments ?? [])
    const extra = atts.length ? '\n\n(As threads criadas para este pedido, ou que receberem um complemento por "forward", recebem os mesmos anexos.)' : ''
    this.enqueue(p, async () => {
      const skills = this.commands(p.id).flatMap((c) => (c.skill ? [c.name] : []))
      const agent = this.coordAgent(p)
      const fresh = rotateSession(p, agent)
      const memory = stableBlock(p.path!)
      const options = { rules: agent !== 'claude', stable: stableChanged(p, p.path!) }
      const prompt = buildPlanPrompt(p, [...this.installed().keys()], asked + extra, skills, fresh, Date.now(), options)
      const res = await this.askCoordinator(p, prompt, atts, pick)
      if ('error' in res) return coordinatorFailed(this, p, res.error)
      holdStable(p, memory)
      await applyPlan(turnHost(this), p, res.plan, route, atts, proposal, said)
    })
  }

  // ---- threads --------------------------------------------------------

  createThread(p: Project, task: PlannedTask, requestId: string, atts: Attachment[] = []): Thread {
    const t = newThread(task, requestId, atts, (a, text, extra) => this.msg(a, text, extra), !!appSettings().allowAllThreads)
    p.threads.push(t)
    return t
  }

  pump(p: Project): void {
    pumpThreads(
      {
        handles: this.handles,
        start: (q, t) => this.startThread(q, t, firstPrompt(q, t), false, t.attachments),
        fail: (q, text, t) => void q.messages.push(this.msg('system', text, t ? { threads: [t.id] } : undefined)),
        touch: () => this.touch(),
        wake: (q, active) => wakeIdle(q, active, MAX_ACTIVE_THREADS, (a, text, extra) => this.msg(a, text, extra), (t, prompt, files) => this.startThread(q, t, prompt, q.synthesized.includes(t.requestId), files)),
        blocked: blockedBy
      },
      p
    )
  }

  startThread(p: Project, t: Thread, prompt: string, direct: boolean, attachments?: Attachment[]): void {
    runThread(this, p, t, prompt, direct, attachments)
  }

  /** a thread stopped: report it or synthesize its request */
  finished(p: Project, t: Thread, direct: boolean): void {
    this.manage(p, { kind: 'finished', thread: t })
    // waiting: the question card is already in the main chat; synthesis waits for the answer
    if (t.state === 'waiting') return
    if (direct && t.state !== 'cancelled') reportDirect(this, p, t)
    else maybeSynthesize(this, p, t.requestId)
  }

  /** the thread manager hears of a thread that stopped, a watcher warning or a pair out of messages */
  manage(p: Project, e: ManageEvent): void {
    this.manager.manage(p, e)
  }

  /** `raw` sends the text as typed (slash commands must start the prompt); a running thread gets it later */
  sendToThread(p: Project, threadId: string, text: string, atts: Attachment[], raw = false, byUser = false): void {
    const t = p.threads.find((x) => x.id === threadId)
    if (!t) return
    const queued = deliverToThread((a, body, extra) => this.msg(a, body, extra), p, t, text, atts, raw, (prompt, files) => this.startThread(p, t, prompt, true, files), byUser)
    if (queued) {
      this.handles.get(t.id)?.release?.()
      this.touch()
    }
  }

  cancelThread(projectId: string, threadId: string): void {
    const p = this.project(projectId)
    const t = p?.threads.find((x) => x.id === threadId)
    if (!p || !t || TERMINAL.has(t.state)) return
    t.state = 'cancelled'
    t.note = 'Cancelado'
    t.watch = undefined
    this.approvals.drop(t)
    this.handles.get(t.id)?.cancel()
    // a thread still waiting its turn has no run to hold its messages
    holdAll(t)
    maybeSynthesize(this, p, t.requestId)
    this.pump(p)
    this.touch()
  }

  respondApproval(projectId: string, threadId: string, id: string, decision: ApprovalDecision): void {
    const t = this.project(projectId)?.threads.find((x) => x.id === threadId)
    if (t) this.approvals.respond(t, id, decision)
  }

  /** "permitir tudo" on or off for a thread; turning it on also answers what is waiting */
  setAllowAll(projectId: string, threadId: string, on: boolean): void {
    const t = this.project(projectId)?.threads.find((x) => x.id === threadId)
    if (!t) return
    if (on && t.approval) return this.approvals.respond(t, t.approval.id, 'all')
    t.allowAll = on || undefined
    this.touch()
  }

  /** the user concludes a thread that waits on them */
  resolveThread(projectId: string, threadId: string): void {
    const p = this.project(projectId)
    const t = p?.threads.find((x) => x.id === threadId)
    if (!p || !t) return
    const synthesize = (q: Project, requestId: string) => maybeSynthesize(this, q, requestId)
    concludeThread({ reporter: this.reporter, synthesize, pump: (q) => this.pump(q), touch: () => this.touch() }, p, t)
    this.manage(p, { kind: 'finished', thread: t })
  }

  /** the user sets aside an interrupted or failed thread: it stops counting as pending */
  retireThread(projectId: string, threadId: string): void {
    const t = this.project(projectId)?.threads.find((x) => x.id === threadId)
    if (!t || !canRetire(t)) return
    retire(t, 'discarded')
    this.touch()
  }
}

import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { AgentEvent, RunHandle, RunOpts } from './adapters/types.ts'
import { ADAPTERS } from './adapters/index.ts'
import type { ThreadApprovals } from './approvals.ts'
import { contextFailure, contextFailText } from '../shared/context-fail.ts'
import { threadAutocompact } from '../shared/context-limit.ts'
import { buildThreadPrompt } from './coordinator.ts'
import { zeroUsage } from './new-thread.ts'
import { afterPlan, execPrompt, inPlan, runSpec } from './phases.ts'
import { addUsage, runOnce, type RunResult } from './run.ts'
import { tierOf } from '../shared/thread-quality.ts'
import { settleThread } from './settle.ts'
import { postQuestion, type AskHost } from './ask-complete.ts'
import { ASK_SYSTEM } from './ask-rule.ts'
import { applyThreadEvent } from './thread-events.ts'
import { runScanner } from './thread-scan.ts'
import { clearTools, resetProgress } from './run-tools.ts'
import { clearUses } from './thread-usage.ts'
import { createRunLog } from './run-log.ts'
import { holdAll, nextQueued } from './message-queue.ts'
import { holdFor } from './thread-hold.ts'
import { afterTurn, midTurn, returnUnread, type Sent } from './thread-queue.ts'
import { takeWaiting } from './thread-pick.ts'

/** What a thread run needs from the engine. */
export interface RunHost {
  handles: Map<string, RunHandle>
  approvals: Pick<ThreadApprovals, 'ask' | 'drop'>
  pluginsFor(path: string | null): string[]
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  touch(): void
  /** silent runs on the thread's session (short report, coordinator question) */
  reporter: { cancel(threadId: string): void; afterRun(p: Project, t: Thread): void } & AskHost['reporter']
  /** the thread stopped (done, waiting, failed or cancelled): report it or synthesize its request */
  finished(p: Project, t: Thread, direct: boolean): void
  /** start what is queued */
  pump(p: Project): void
  /** the thread stopped running (no turn follows this one): start what is queued in every project */
  ended?(t: Thread): void
}

type Run = (t: Thread, opts: RunOpts, onEvent: (e: AgentEvent) => void) => { handle: RunHandle; result: Promise<RunResult> }
const realRun: Run = (t, opts, onEvent) => runOnce(ADAPTERS[t.agent], opts, onEvent)

/**
 * Runs one turn of a thread. A `pesado` thread still in its planning phase runs read-only on
 * the plan's model; when the plan comes back the same thread goes straight on to execution,
 * and only the end of that counts as the thread stopping.
 */
export function runThread(host: RunHost, p: Project, t: Thread, prompt: string, direct: boolean, attachments?: Attachment[], run: Run = realRun): void {
  const planning = inPlan(t)
  // a choice still in line (made while planning, or while waiting for a slot) is what this turn runs with
  if (!planning) takeWaiting(t)
  // the user (or the queue) takes the session: a silent run on it stops first
  host.reporter.cancel(t.id)
  // a new turn has a new summary to send (after the cancel, whose fallback may mark the old one)
  t.reporting = undefined
  t.reportedAt = undefined
  t.reportError = undefined
  t.state = 'running'
  t.askClosed = undefined
  t.resolved = false
  t.pending = undefined
  t.review = undefined
  t.kept = undefined
  t.retired = undefined
  t.note = planning ? 'Planejando…' : 'Iniciando…'
  t.aliveAt = t.activityAt = t.runAt = new Date().toISOString()
  clearTools(t)
  resetProgress(t, Date.parse(t.runAt))
  t.watch = undefined
  t.life = undefined
  clearUses(t)
  t.todos = []
  t.steps = []
  t.stepCount = 0
  // the task list belongs to the session: without one to resume, there is nothing to carry over
  if (!t.sessionId) t.tasks = undefined
  const log = createRunLog({ project: p.id, thread: t.id, agent: t.agent, phase: planning ? 'plan' : 'work' })
  t.updatedAt = new Date().toISOString()
  // a cancel that never reaches the thread's state (project removed, app quitting) is still a cancel
  let cancelled = false
  // queued messages handed to this turn, until it shows it read them
  const sent: Sent[] = []
  const msg: RunHost['msg'] = (author, text, extra) => host.msg(author, text, extra)
  // media made by commands shows up while the run goes on, not only at its end
  const scanner = runScanner(p, t, () => host.touch())
  // a run that only waits on background tasks gives its slot back (the state stays `running`)
  let wasHeld = false
  const { handle: inner, result } = run(
    t,
    {
      cwd: p.path!,
      prompt,
      sessionId: t.sessionId,
      tasks: t.tasks,
      ...runSpec(t),
      thread: { projectId: p.id, threadId: t.id },
      allowAll: !!p.allowAll,
      tag: { kind: planning ? 'plan' : 'work', projectId: p.id, threadId: t.id, tier: tierOf(t) },
      // the wait for the user is not silence from the agent
      approve: (a) =>
        host.approvals.ask(t, a, !!p.allowAll).then((decision) => {
          t.aliveAt = new Date().toISOString()
          host.touch()
          return decision
        }),
      plugins: host.pluginsFor(p.path ?? null),
      autocompact: threadAutocompact(t.context?.limit),
      appendSystem: t.agent === 'claude' ? ASK_SYSTEM : undefined,
      attachments,
      // the planning session ends with its plan
      holdBackground: planning ? undefined : holdFor(t)
    },
    (e) => {
      log.event(e)
      const changed = applyThreadEvent(p, t, e)
      if (e.kind === 'tool-end' && !planning) scanner.poke()
      if (e.kind === 'done') scanner.stop()
      // the planning phase takes nothing: its session ends with the plan
      const delivered = e.kind === 'tool-end' && !planning && t.state === 'running' && midTurn(msg, t, handle.push, sent)
      if (changed || delivered) host.touch()
      // that signal comes only after a result, when `inner` exists
      if (e.kind === 'progress' && e.id.startsWith('bg:')) {
        const nowHeld = inner.held?.() ?? false
        if (nowHeld && !wasHeld) host.pump(p)
        wasHeld = nowHeld
      }
    }
  )
  const handle: RunHandle = {
    done: inner.done,
    cancel: () => {
      cancelled = true
      scanner.stop()
      returnUnread(t, sent)
      holdAll(t)
      inner.cancel()
    },
    push: inner.push?.bind(inner),
    held: () => inner.held?.() ?? false,
    // a message for a run waiting on its background tasks goes into it, so they live on
    release: () => {
      if (!inner.held?.()) return
      if (midTurn(msg, t, handle.push, sent)) host.touch()
      if (nextQueued(t)) inner.release?.()
    },
    pid: () => inner.pid?.()
  }
  host.handles.set(t.id, handle)
  host.touch()
  void result.then((r) => {
    scanner.stop()
    log.end(!!r.done?.ok)
    // cancelled and started again before this run closed: the thread belongs to the new run
    // (what it spent is still the thread's)
    if (host.handles.get(t.id) !== handle) return addUsage(t.usage, r.usage)
    host.handles.delete(t.id)
    t.watch = undefined
    t.life = undefined
    host.approvals.drop(t)
    clearTools(t)
    clearUses(t)
    if (r.sessionId) t.sessionId = r.sessionId
    addUsage(t.usage, r.usage)
    t.updatedAt = new Date().toISOString()
    if (planning) {
      addUsage((t.plan!.usage ??= zeroUsage()), r.usage)
      const next = afterPlan(t, r, cancelled)
      if (next === 'exec') {
        t.messages.push(host.msg('agent', `**Plano** (${t.plan!.model})\n\n${t.plan!.text!}`, { plan: true }))
        return runThread(host, p, t, execPrompt(p, t), direct, t.attachments, run)
      }
      if (next === 'fallback') {
        takeWaiting(t)
        const full = contextFailure(r.done?.error)
        const why = full ? contextFailText(full, false).note : (r.done?.error ?? 'sem resposta')
        t.messages.push(host.msg('system', `Plano indisponível (${why}): seguindo em fase única com ${t.model}.`))
        return runThread(host, p, t, buildThreadPrompt(p, t.objective, t.agent, t.skill), direct, t.attachments, run)
      }
    }
    try {
      returnUnread(t, sent)
      const q = settleThread(t, r.done, msg)
      if (q) postQuestion({ msg, touch: () => host.touch(), reporter: host.reporter }, p, t, q, r.done!.text)
      // a good turn with messages waiting goes straight on; only the end of that is the thread stopping
      const more = (prompt: string, files: Attachment[]) => runThread(host, p, t, prompt, direct, files, run)
      if (t.state === 'done' && afterTurn(msg, p, t, more)) return
      // failed, cancelled or asking: what is queued waits for the user
      if (t.state !== 'done') holdAll(t)
      host.finished(p, t, direct)
      host.reporter.afterRun(p, t)
    } catch (e) {
      // the line must not stop because closing this turn failed
      if (t.state === 'running') {
        t.state = 'failed'
        t.note = `Erro ao fechar o turno: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200)
      }
      host.touch()
    }
    // the slot it gave back may let any project's queue go
    if (host.ended) host.ended(t)
    else host.pump(p)
  })
}

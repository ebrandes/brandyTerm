import { runThread, type RunHost } from './thread-run.ts'
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { AgentEvent, RunHandle, RunOpts } from './adapters/types.ts'
import type { RunResult } from './run.ts'

/** Drives runThread with a fake agent whose turns end when the test says so (message queue tests). */

const usage = { input: 1, output: 1, cached: 0, costUsd: 0 }
export const ok = (text: string, sessionId: string): RunResult => ({ done: { kind: 'done', ok: true, text }, sessionId, usage })
export const bad: RunResult = { done: { kind: 'done', ok: false, text: '', error: 'limite' }, usage }

export function later() {
  let resolve!: (r: RunResult) => void
  const result = new Promise<RunResult>((r) => (resolve = r))
  return { result, resolve }
}

/** `push`: the agent takes messages mid-turn (Claude); without it, it does not (Codex) */
export function queueRig(results: (RunResult | Promise<RunResult>)[], over: Partial<Thread> = {}, agent: { push?: boolean; refuse?: boolean } = {}) {
  const p = { id: 'p', name: 'Demo', path: '/tmp/demo', messages: [], threads: [] } as unknown as Project
  const t = {
    id: 't', title: 'Login', agent: 'claude', objective: 'arrumar o login', model: 'sonnet', effort: 'medium', state: 'queued',
    plan: { model: 'fable', effort: 'medium' }, messages: [], todos: [], steps: [], usage: { input: 0, output: 0, cached: 0, measured: false }, ...over
  } as unknown as Thread
  const runs: RunOpts[] = []
  const pushed: string[] = []
  const reads: boolean[] = []
  const finished: boolean[] = []
  const log: string[] = []
  let onEvent: (e: AgentEvent) => void = () => {}
  let id = 0
  const host: RunHost = {
    handles: new Map(),
    approvals: { ask: async () => 'deny', drop: () => {} } as unknown as RunHost['approvals'],
    pluginsFor: () => [],
    msg: (author, text, extra) => ({ id: String(++id), author, text, time: '', ...extra }) as Message,
    touch: () => {},
    reporter: { cancel: () => log.push('reporter.cancel'), afterRun: () => log.push('reporter.afterRun'), complete: () => false },
    finished: (_p, _t, direct) => (log.push('finished'), finished.push(direct)),
    pump: () => log.push('pump')
  }
  const start = (prompt: string, direct: boolean, attachments?: Attachment[]) =>
    runThread(host, p, t, prompt, direct, attachments, (_t, opts, listen) => {
      runs.push(opts)
      onEvent = listen
      const handle: RunHandle = { done: Promise.resolve(), cancel() {} }
      if (agent.push)
        handle.push = (text) => {
          if (agent.refuse) return false
          const n = pushed.push(text) - 1
          return () => !!reads[n]
        }
      return { handle, result: Promise.resolve(results.shift()!) }
    })
  return {
    p, t, runs, pushed, finished, log, host, start,
    emit: (e: AgentEvent) => onEvent(e),
    read: (n: number) => void (reads[n] = true),
    readAll: () => pushed.forEach((_, n) => (reads[n] = true)),
    settle: () => new Promise((r) => setTimeout(r, 5))
  }
}

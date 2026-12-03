// A general chat with a fake host, for its tests.
import type { AgentId, Project } from '../shared/types.ts'
import type { AgentEvent, RunOpts } from './adapters/types.ts'
import { restoreGeneral } from './general-archive.ts'
import { createGeneralChat, type GeneralHost } from './general-chat.ts'
import type { Decision } from './general-route.ts'

const project = (name: string, id = name) => ({ id, name, path: `/code/${name}`, demo: false }) as Project

export function setup(replies: (Decision | { error: string })[], over: Partial<GeneralHost> = {}) {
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
    findRepos: async () => ({ error: '' }),
    cloneDest: (name) => `/code/${name}`,
    checkCreate: (path) => ({ path, exists: false }),
    createFolder: (path) => {
      log.push(['mkdir', path])
      return { path }
    },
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

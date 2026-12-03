// The general chat in the app: what its service gets from this machine, and the window's channels.
// Every channel is closed to paired machines: it spends this machine's account and opens this machine's folders.
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Engine } from './engine.ts'
import type { AgentId } from '../shared/types.ts'
import { ADAPTERS } from './adapters/index.ts'
import { vivoBlock } from './adapters/antigravity-vivo.ts'
import { runOnce } from './run.ts'
import { cloneDest, cloneRepo, findFolders, inNotes, isDir, searchRoots } from './general-actions.ts'
import { checkCreate, createFolder } from './general-create.ts'
import { archiveGeneral, readGeneralArchive } from './general-archive.ts'
import { createGeneralChat, type GeneralChatService } from './general-chat.ts'
import { findRepos } from './general-repos.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export function registerGeneralIpc(engine: Engine, userData: string, archiveDir: string): GeneralChatService {
  const home = homedir()
  const chat = createGeneralChat({
    state: () => engine.state.general!,
    projects: () => engine.state.projects,
    installed: () => [...engine.installed().keys()],
    forward: (id, text) => engine.send(id, text),
    addProject: (path) => engine.addProject(path),
    changed: () => {
      archiveGeneral(engine.state.general!, archiveDir)
      engine.touch()
    },
    cwd: () => {
      const dir = join(userData, 'general-cwd')
      mkdirSync(dir, { recursive: true })
      return dir
    },
    home,
    run: (agent, opts, onEvent) => runOnce(ADAPTERS[agent], opts, onEvent),
    isDir,
    findFolders: (name) => findFolders(name, searchRoots(engine.state.projects, home), home),
    findRepos: (query) => findRepos(query),
    forbidden: (path) => inNotes(path, home),
    cloneDest: (name) => cloneDest(name, engine.state.projects, home),
    checkCreate: (path) => checkCreate(path, { home, userData }),
    createFolder: (path) => createFolder(path, { home, userData }),
    clone: (url, dest) => cloneRepo(url, dest),
    blocked: (agent, path) => (agent === 'antigravity' ? vivoBlock(path, [], home) : undefined)
  })

  const text = (v: unknown): string => (typeof v === 'string' ? v : '')
  // the answer arrives through the state, so nothing waits for it here
  registry.add('general:send', (t: unknown): void => {
    void chat.send(text(t))
  }, ruleOf('general:send'))
  registry.add('general:set-agent', (a: unknown): void => {
    if (typeof a === 'string' && Object.hasOwn(ADAPTERS, a)) chat.setAgent(a as AgentId)
  }, ruleOf('general:set-agent'))
  registry.add('general:confirm', (a: unknown): void => {
    if (isObj(a) && Number.isInteger(a.option)) void chat.confirm(text(a.proposalId), a.option as number)
  }, ruleOf('general:confirm'))
  registry.add('general:cancel', (id: unknown): void => chat.cancel(text(id)), ruleOf('general:cancel'))
  registry.add('general:stop', (): void => chat.stop(), ruleOf('general:stop'))
  registry.add('general:archived', () => readGeneralArchive(archiveDir), ruleOf('general:archived'))
  return chat
}

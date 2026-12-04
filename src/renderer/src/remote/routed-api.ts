// window.brandy as the renderer sees it: calls about a project go to the machine that owns it. No DOM/Electron.
import type { BrandyApi } from '../../../shared/api.ts'
import type { ArchivedThreadInfo } from '../../../shared/types.ts'
import type { ResolvedPath } from '../../../shared/file-links.ts'
import { REMOTE_TERMINAL } from '../../../shared/remote/messages.ts'
import { createMergedState } from './merged-state.ts'
import { parseId, remoteId, routeCall, splitIds } from './route.ts'
import { createVariants } from './variants.ts'

const OTHER_MACHINE = { ok: false, error: 'Só dá para mudar o ícone na máquina do projeto.' }
const elsewhere = (projectId: string) => parseId(projectId).machineId !== null

/** `onError`: failures the merged answer leaves out (an unreachable host's archived threads), for the Notice. */
export function createRoutedApi(
  local: BrandyApi, openUrl: (url: string) => void = () => {}, onError: (e: unknown) => void = () => {}
): BrandyApi {
  const state = createMergedState(local)
  const variants = createVariants(local, openUrl)

  const via = <T>(channel: string, arg: unknown, run: (a: any) => Promise<T>): Promise<T> => {
    const r = routeCall(channel, arg)
    if (r.machineId === null) return run(arg)
    return local.remote.call({ machineId: r.machineId, channel, arg: r.arg }) as Promise<T>
  }

  const isRemote = (channel: string, arg: unknown): boolean => routeCall(channel, arg).machineId !== null

  /** archive:list over several machines in parallel; an unreachable host adds nothing (reported), a local failure fails. */
  async function listArchived(ids: string[]): Promise<ArchivedThreadInfo[]> {
    const groups = [...splitIds(ids)]
    const parts = await Promise.all(groups.map(async ([machineId, list]) => {
      if (machineId === null) return local.listArchived(list as string[])
      try {
        const r = (await local.remote.call({ machineId, channel: 'archive:list', arg: list })) as ArchivedThreadInfo[]
        return r.map(a => ({ ...a, projectId: remoteId(machineId, a.projectId) }))
      } catch (e) {
        onError(e)
        return []
      }
    }))
    const all = parts.flat()
    return groups.length > 1 ? all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : all
  }

  async function resolveFiles(a: Parameters<BrandyApi['files']['resolve']>[0]): Promise<(ResolvedPath | null)[]> {
    const { machineId, arg } = routeCall('artifact:read', a)
    if (machineId === null) return local.files.resolve(a)
    try {
      const found = await local.remote.call({ machineId, channel: 'view:resolve', arg }) as (ResolvedPath | null)[]
      // whatever the host says, nothing of its disk is opened or revealed here
      return a.paths.map((_, i) => {
        const f = found[i]
        return f ? { ...f, canOpen: false, remote: { ...f.remote, machineId } } : null
      })
    } catch {
      // an offline host, or one on a version without the viewer: nothing known, so nothing linked or marked missing
      return []
    }
  }

  return {
    ...local,
    getState: () => state.get(),
    onState: cb => state.subscribe(cb),
    listArchived,
    removeProject: id => via('project:remove', id, a => local.removeProject(a)),
    renameProject: a => via('project:rename', a, x => local.renameProject(x)),
    setProjectArchived: a => via('project:archive', a, x => local.setProjectArchived(x)),
    clearCoordinatorContext: a => via('project:clear-context', a, x => local.clearCoordinatorContext(x)),
    // the folder lives on the other machine: nothing to open here
    revealProject: a => isRemote('project:reveal', a)
      ? Promise.resolve({ ok: false, error: 'A pasta está em outra máquina.' })
      : local.revealProject(a),
    // another machine's project shows initials: its icon is chosen there, and its logo is not here
    setProjectLook: a => elsewhere(a.projectId) ? Promise.resolve(OTHER_MACHINE) : local.setProjectLook(a),
    pickProjectIcon: a => elsewhere(a.projectId) ? Promise.resolve(OTHER_MACHINE) : local.pickProjectIcon(a),
    projectIconImage: (id, source) => elsewhere(id) ? Promise.resolve(null) : local.projectIconImage(id, source),
    // the logs are this machine's, whatever project is open
    openLogs: () => local.openLogs(),
    readLogs: area => local.readLogs(area),
    summarizeLogs: area => local.summarizeLogs(area),
    cancelLogSummary: area => local.cancelLogSummary(area),
    send: a => via('chat:send', a, x => local.send(x)),
    saveAttachment: a => via('attach:save', a, x => local.saveAttachment(x)),
    readArtifact: a => via('artifact:read', a, x => local.readArtifact(x)),
    diffArtifact: a => via('artifact:diff', a, x => local.diffArtifact(x)),
    ...variants,
    listCommands: id => via('commands:list', id, x => local.listCommands(x)),
    listFiles: a => via('fs:list', a, x => local.listFiles(x)),
    cancelThread: a => via('thread:cancel', a, x => local.cancelThread(x)),
    cancelCoordinator: a => via('coordinator:cancel', a, x => local.cancelCoordinator(x)),
    interruptThread: a => via('thread:interrupt', a, x => local.interruptThread(x)),
    parkThread: a => via('thread:park', a, x => local.parkThread(x)),
    approveTool: a => via('thread:approve', a, x => local.approveTool(x)),
    reportThread: a => via('thread:report', a, x => local.reportThread(x)),
    resolveThread: a => via('thread:resolve', a, x => local.resolveThread(x)),
    retireThread: a => via('thread:retire', a, x => local.retireThread(x)),
    cancelQueued: a => via('queue:cancel', a, x => local.cancelQueued(x)),
    editQueued: a => via('queue:edit', a, x => local.editQueued(x)),
    resendQueued: a => via('queue:resend', a, x => local.resendQueued(x)),
    setAllowAll: a => via('thread:allowAll', a, x => local.setAllowAll(x)),
    reopenArchived: a => via('archive:reopen', a, x => local.reopenArchived(x)),
    startProcess: a => via('process:start', a, x => local.startProcess(x)),
    stopProcess: a => via('process:stop', a, x => local.stopProcess(x)),
    removeProcess: a => via('process:remove', a, x => local.removeProcess(x)),
    // the scan reads this machine only: a remote project shows none
    // stopping what another computer runs is not offered: its list is never shown here
    stopDetected: a => isRemote('process:stop-detected', a)
      ? Promise.resolve({ ok: false as const, error: 'não disponível em projetos remotos' }) : local.stopDetected(a),
    detectedProcesses: id => isRemote('process:detected', id) ? Promise.resolve([]) : local.detectedProcesses(id),
    // a remote project's messages name files on the other machine: it says which exist, and they are only viewed
    files: { ...local.files, resolve: resolveFiles },
    term: {
      ...local.term,
      // remote terminals arrive in phase 3: without output events they would be blind
      open: a => isRemote('term:open', a) ? Promise.reject(new Error(REMOTE_TERMINAL)) : local.term.open(a),
      write: async a => { if (!isRemote('term:write', a)) await local.term.write(a) },
      resize: async a => { if (!isRemote('term:resize', a)) await local.term.resize(a) },
      kill: async id => { if (!isRemote('term:kill', id)) await local.term.kill(id) }
    }
  }
}

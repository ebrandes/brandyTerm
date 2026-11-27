// What installing and removing do to the running app. No electron here: everything comes in.
import type { AddReply, RemoveReply } from '../../shared/plugin-add.ts'
import { readList, turnOff, writeList } from '../skills/project-list.ts'
import { listAdded, removeAdded } from './store.ts'
import type { AddSession, InstallArgs } from './session.ts'

export interface ActionDeps {
  userData: string
  session: Pick<AddSession, 'install'>
  /** thread-plugins.json: on or off for threads */
  setOn(id: string, on: boolean): void
  /** re-reads what is installed and redraws the panels */
  refresh(): void
  projects(): { id: string; path?: string | null }[]
  /** the skills panel switch of a project that has its own list */
  enableIn(projectPath: string, id: string): Promise<{ ok: boolean; erro?: string }>
  log(level: 'info' | 'error', message: string, data: Record<string, unknown>): void
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

const hasList = (path: string) => {
  const r = readList(path)
  return !!r.list || !!r.erro
}

/** Installs what was reviewed and turns it on, also in the viewed project when it keeps a list. */
export async function install(d: ActionDeps, args: InstallArgs & { projectId?: string }): Promise<AddReply> {
  const done = d.session.install(args)
  if (!done.ok) {
    d.log('error', 'instalação de plugin recusada', { erro: done.erro })
    return done
  }
  const notes: string[] = []
  try {
    d.setOn(done.id, true)
    const viewed = d.projects().find((p) => p.id === args.projectId)?.path
    if (viewed && hasList(viewed)) {
      const r = await d.enableIn(viewed, done.id)
      if (!r.ok) notes.push(r.erro ?? 'Não deu para ligar neste projeto.')
    }
    const others = d.projects().filter((p) => p.path && p.path !== viewed && hasList(p.path))
    if (others.length) notes.push('Projetos com lista própria de skills precisam ligá-lo no painel Skills deles.')
  } catch (err) {
    notes.push(`Instalado, mas não foi ligado: ${message(err)}`)
  }
  d.refresh()
  d.log('info', 'plugin instalado pelo app', { id: done.id, avisos: notes })
  return notes.length ? { ...done, aviso: notes.join(' ') } : done
}

/** Takes the id out of every project list, so no panel is left asking to install it. */
function forget(d: ActionDeps, id: string): string[] {
  const failed: string[] = []
  for (const p of d.projects()) {
    if (!p.path) continue
    try {
      const { list } = readList(p.path)
      if (!list?.plugins.some((x) => x.id === id)) continue
      writeList(p.path, turnOff(list, { id, tipo: 'plugin', descricao: '', tags: [] }))
    } catch (err) {
      failed.push(`${p.path}: ${message(err)}`)
    }
  }
  return failed
}

/** Only what the app installed can be removed. */
export function remove(d: ActionDeps, id: string): RemoveReply {
  if (!listAdded(d.userData).some((p) => p.id === id)) return { ok: false, erro: `${id} não foi instalado pelo app.` }
  try {
    // off first: no new run picks up a folder that is going away
    d.setOn(id, false)
    removeAdded(d.userData, id)
  } catch (err) {
    d.refresh()
    d.log('error', 'falha ao remover plugin', { id, error: message(err) })
    return { ok: false, erro: message(err) }
  }
  const failed = forget(d, id)
  d.refresh()
  d.log('info', 'plugin removido pelo app', { id, falhas: failed })
  return failed.length ? { ok: true, aviso: `Removido, mas a lista de skills não mudou em: ${failed.join('; ')}` } : { ok: true }
}

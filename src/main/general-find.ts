// A name that is not a registered project: a folder on this computer, else a repository on
// GitHub. It only prepares the card; nothing is opened or cloned here.
import type { GeneralOption } from '../shared/general-chat.ts'
import type { AgentId } from '../shared/types.ts'
import type { GeneralHost } from './general-chat.ts'
import { cites, onlyFetch, pathsIn, repoName, type RepoQuery } from './general-route.ts'

export type Found =
  | { intro: string; options: GeneralOption[] }
  /** it exists, but this agent must not get it */
  | { blocked: string }
  /** nothing to offer; `why`: what GitHub answered */
  | { why: string }

/** `message`: what the user wrote now, read for a folder when the model asked about a project */
export async function lookFor(host: GeneralHost, q: RepoQuery, agent: AgentId, message: string | undefined): Promise<Found> {
  const { name } = q
  const written = message ? pathsIn(message, host.home).filter((p) => host.isDir(p) && !host.forbidden(p)) : []
  const folders = written.length ? written : host.findFolders(name)
  if (folders.length) {
    const options = folders.filter((p) => !host.blocked(agent, p)).map((path): GeneralOption => ({ kind: 'open', name, path }))
    if (!options.length) return { blocked: host.blocked(agent, folders[0])! }
    const intro = options.length === 1 ? `${name} não está cadastrado. Achei esta pasta:` : `${name} não está cadastrado e há mais de uma pasta possível. Qual é?`
    return { intro, options }
  }
  const search = await host.findRepos(q)
  if ('error' in search) return { why: search.error }
  const all = search.repos.map((r) => {
    const repo = repoName(r.url)!
    return { kind: 'clone' as const, name: repo, repo: r.url, dest: host.cloneDest(repo), fullName: r.fullName, description: r.description, private: r.private }
  })
  const options = all.filter((o) => !host.blocked(agent, o.dest))
  if (!options.length) return all.length ? { blocked: host.blocked(agent, all[0].dest)! } : { why: '' }
  const one = options.length === 1
  const intro = !search.exact
    ? `Não achei um repositório chamado exatamente ${name}. ${one ? 'Este é parecido; é ele?' : 'Estes são parecidos. Qual clono?'}`
    : one ? 'Achei este repositório. Posso clonar e adicionar como projeto:' : 'Achei mais de um. Qual clono?'
  return { intro, options }
}

/**
 * What goes to the coordinator after opening or cloning `name`: the work in the request, or the one
 * still waiting about it. Empty when the user only asked for the project itself.
 */
export function workFor(name: string, request: string, waiting: string | undefined): string {
  if (!onlyFetch(request, name)) return request
  return waiting && cites(waiting, name) && !onlyFetch(waiting, name) ? waiting : ''
}

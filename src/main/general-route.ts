// Where a general chat message goes. Pure: the model proposes {reply, project, repo}, this checks
// it against the registered projects and against what the user really wrote.
import { basename, join } from 'node:path'
import type { Project } from '../shared/types.ts'

export interface Decision {
  reply: string
  project?: string
  repo?: string
  /** name of a new project the user asked for; the folder never comes from the model */
  create?: string
  /** name, or owner/name, of a repository to download without a written address */
  find?: string
  /** name of a project or folder to open, with no task */
  open?: string
}

/** a repository to look for; `name` may be written with spaces ("Dispatcher Prep") */
export interface RepoQuery {
  owner?: string
  name: string
}

export type Route =
  /** `taken`: a new project was asked for with the name of a registered one */
  | { kind: 'answer'; suggest: Project[]; taken?: string }
  | { kind: 'create'; name: string }
  | { kind: 'forward'; project: Project }
  | { kind: 'ambiguous'; projects: Project[] }
  /** shows a registered project; nothing is forwarded */
  | { kind: 'open'; project: Project }
  /** not registered, to be looked for in the project folders and on GitHub */
  | ({ kind: 'find' } & RepoQuery)
  /** not registered; `refused`: the model gave an address the user did not write or that is not allowed */
  | { kind: 'unknown'; name: string; repo?: string; refused?: boolean }

export const norm = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const compact = (s: string): string => norm(s).replace(/[^\p{L}\p{N}]/gu, '')

/** projects the general chat may send work to: real, active and on this machine */
export function eligible(projects: Project[]): Project[] {
  return projects.filter((p) => !p.demo && !p.archivedAt && !p.machine?.remote && !!p.path)
}

const namesOf = (p: Project) => [p.name, basename(p.path ?? '')].filter(Boolean)

export function named(name: string, projects: Project[]): Project[] {
  const want = compact(name)
  return want ? eligible(projects).filter((p) => namesOf(p).some((n) => compact(n) === want)) : []
}

/** the name appears in the text as whole words, whatever separates them */
export function cites(text: string, name: string): boolean {
  const words = norm(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return !!words.length && new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[\\s_.-]*')}(?![\\p{L}\\p{N}])`, 'u').test(norm(text))
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

export function parseDecision(structured: unknown, text: string): Decision {
  let raw = structured as Record<string, unknown> | undefined
  if (!raw || typeof raw !== 'object') {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    try {
      raw = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : undefined
    } catch {
      raw = undefined
    }
  }
  if (!raw || typeof raw.reply !== 'string') return { reply: text.trim() || 'O agente não devolveu resposta.' }
  return { reply: raw.reply.trim(), project: str(raw.project), repo: str(raw.repo), create: str(raw.create), find: str(raw.find), open: str(raw.open) }
}

const HTTPS = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/[A-Za-z0-9._~\/-]+$/
const SSH = /^ssh:\/\/([A-Za-z0-9_][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9.-]*(:\d+)?\/[A-Za-z0-9._~\/-]+$/
const SCP = /^git@[A-Za-z0-9][A-Za-z0-9.-]*:[A-Za-z0-9._~][A-Za-z0-9._~\/-]*$/

/** folder name for a clone, or undefined when the address gives no safe one */
export function repoName(url: string): string | undefined {
  const name = url.replace(/\/+$/, '').split(/[/:]/).pop()?.replace(/\.git$/, '')
  return name && /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(name) ? name : undefined
}

export function validRepoUrl(url: string): boolean {
  return (HTTPS.test(url) || SSH.test(url) || SCP.test(url)) && !!repoName(url)
}

// no leading "-" or ".": these words go into gh's command line
const WORD = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/

export function parseFind(value: string): RepoQuery | undefined {
  const parts = value.normalize('NFD').replace(/\p{M}/gu, '').trim().split('/')
  if (parts.length > 2 || value.length > 100) return undefined
  const name = parts.at(-1)!.trim().split(/\s+/)
  const owner = parts.length === 2 ? parts[0].trim() : undefined
  if (!name.every((w) => WORD.test(w)) || (owner !== undefined && !WORD.test(owner))) return undefined
  return { ...(owner ? { owner } : {}), name: name.join(' ') }
}

const GITHUB = /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([^/]+\/[^/]+?)(?:\.git)?\/?$/

const FETCH = /(?<![\p{L}\p{N}])(baix|clon|abr|pux|import|download|open)\p{L}*/u
const FILLER = new Set(
  'o a os as um uma meu minha esse este essa esta de do da no na em para pra e ao com por favor pf repo repositorio projeto github git app brandyterm pode me mim aqui ai la feito agora ele nele vamos trabalharmos trabalhar quero queria preciso adicionar adiciona adicione the repository project please can you from it'.split(' ')
)

/** the message only asks to download or open `name`: there is no work to send to its coordinator */
export function onlyFetch(text: string, name: string): boolean {
  const own = new Set(norm(name).split(/[^\p{L}\p{N}]+/u))
  const words = text.split(/\s+/).map(trimToken).filter((t) => t && !validRepoUrl(t) && !PATH_START.test(t))
  const rest = words.flatMap((t) => norm(t).split(/[^\p{L}\p{N}]+/u)).filter(Boolean)
  return rest.every((w) => own.has(w) || w === compact(name) || FILLER.has(w) || FETCH.test(w))
}

const trimToken = (t: string) => t.replace(/^[<("'`\[]+/, '').replace(/[>)"'`\].,;:!?]+$/, '')
const bare = (url: string) => url.replace(/\/+$/, '')

export function urlsIn(text: string): string[] {
  return text.split(/\s+/).map(trimToken).filter(validRepoUrl)
}

// starts a folder path: /x, ~/x, and on Windows ~\x, C:\x or C:/x
const PATH_START = /^(~[\\/]|\/|[A-Za-z]:[\\/])/

/** folders the user wrote: quoted, or a word that starts like a path (the caller checks them) */
export function pathsIn(text: string, home: string): string[] {
  const quoted = [...text.matchAll(/["'`]((?:~[\\/]|\/|[A-Za-z]:[\\/])[^"'`\n]+)["'`]/g)].map((m) => m[1])
  const words = text.split(/\s+/).map(trimToken).filter((t) => PATH_START.test(t) && /^[^\\/]/.test(t.replace(PATH_START, '')))
  const found = (quoted.length ? quoted : words).map((t) => (/^~[\\/]/.test(t) ? join(home, t.slice(2)) : t))
  return [...new Set(found.map((p) => join(p, '.')))]
}

/** a message that only answers "which folder or repository?": the earlier request is the one to forward */
export function onlyLocator(text: string): boolean {
  const rest = text.split(/\s+/).map(trimToken).filter((t) => t && !validRepoUrl(t) && !PATH_START.test(t))
  return rest.length <= 4 && rest.length < text.trim().split(/\s+/).length
}

const answer = (suggest: Project[] = []): Route => ({ kind: 'answer', suggest })

/**
 * Nothing leaves the chat on the model's word alone: forwarding or asking for a folder takes the
 * last message citing the project (or only giving the folder or address asked for). Looking for a
 * repository or opening a project only shows a card, so "download that project" may also take
 * the name from an earlier message of the user.
 */
export function decideRoute(d: Decision, userTexts: string[], projects: Project[]): Route {
  if (d.create && !d.repo) {
    const same = named(d.create, projects)
    return same.length ? { kind: 'answer', suggest: same, taken: d.create } : { kind: 'create', name: d.create }
  }
  const last = userTexts.at(-1) ?? ''
  const cited = (names: string[]) => onlyLocator(last) || names.some((n) => cites(last, n))
  const wanted = (names: string[]) => cited(names) || (FETCH.test(norm(last)) && userTexts.some((t) => names.some((n) => cites(t, n))))
  const written = !!d.repo && userTexts.flatMap(urlsIn).some((u) => bare(u) === bare(d.repo!))

  /** a repository or project asked for by name */
  const look = (q: RepoQuery): Route => {
    const hits = named(q.name, projects)
    if (!wanted([q.name])) return answer(hits)
    if (hits.length > 1) return answer(hits)
    return hits.length ? { kind: 'open', project: hits[0] } : { kind: 'find', ...q }
  }
  const find = d.find && !written ? parseFind(d.find) : undefined
  if (find) return look(find)
  if (d.open && !d.repo) {
    const hits = named(d.open, projects)
    if (!wanted([d.open, ...hits.flatMap(namesOf)])) return answer(hits)
    if (hits.length) return hits.length === 1 ? { kind: 'open', project: hits[0] } : answer(hits)
    return { kind: 'unknown', name: d.open }
  }

  if (!d.project && !d.repo) return answer()
  const name = d.project ?? repoName(d.repo!)
  const hits = name ? named(name, projects) : []
  if (hits.length === 1) return cited([name!, ...namesOf(hits[0])]) ? { kind: 'forward', project: hits[0] } : answer(hits)
  if (hits.length > 1) return { kind: 'ambiguous', projects: hits }
  if (!d.repo) return wanted([name!]) ? { kind: 'unknown', name: name! } : answer()
  const label = name ?? 'repositório'
  if (written && validRepoUrl(d.repo)) return { kind: 'unknown', name: label, repo: d.repo }
  // an address the model found: only its name is used, and the app looks it up itself
  const github = validRepoUrl(d.repo) ? GITHUB.exec(d.repo)?.[1] : undefined
  const guess = github ? parseFind(github) : undefined
  if (guess && wanted([guess.name])) return look(guess)
  return { kind: 'unknown', name: label, refused: true }
}

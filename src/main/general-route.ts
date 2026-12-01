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
}

export type Route =
  /** `taken`: a new project was asked for with the name of a registered one */
  | { kind: 'answer'; suggest: Project[]; taken?: string }
  | { kind: 'create'; name: string }
  | { kind: 'forward'; project: Project }
  | { kind: 'ambiguous'; projects: Project[] }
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
  return { reply: raw.reply.trim(), project: str(raw.project), repo: str(raw.repo), create: str(raw.create) }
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
 * last message citing the project (or only giving the folder or address asked for).
 */
export function decideRoute(d: Decision, userTexts: string[], projects: Project[]): Route {
  if (d.create && !d.repo) {
    const same = named(d.create, projects)
    return same.length ? { kind: 'answer', suggest: same, taken: d.create } : { kind: 'create', name: d.create }
  }
  if (!d.project && !d.repo) return answer()
  const name = d.project ?? repoName(d.repo!)
  const hits = name ? named(name, projects) : []
  const last = userTexts.at(-1) ?? ''
  const cited = (names: string[]) => onlyLocator(last) || names.some((n) => cites(last, n))
  if (hits.length === 1) return cited([name!, ...namesOf(hits[0])]) ? { kind: 'forward', project: hits[0] } : answer(hits)
  if (hits.length > 1) return { kind: 'ambiguous', projects: hits }
  if (!d.repo) return cited([name!]) ? { kind: 'unknown', name: name! } : answer()
  const written = userTexts.flatMap(urlsIn).some((u) => bare(u) === bare(d.repo!))
  const label = name ?? 'repositório'
  return written && validRepoUrl(d.repo) ? { kind: 'unknown', name: label, repo: d.repo } : { kind: 'unknown', name: label, refused: true }
}

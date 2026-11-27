// Where a general chat message goes. Pure: the model proposes {reply, project, repo}, this checks
// it against the registered projects and against what the user really wrote.
import { basename, join } from 'node:path'
import type { Project } from '../shared/types.ts'

export interface Decision {
  reply: string
  project?: string
  repo?: string
}

export type Route =
  | { kind: 'answer'; suggest: Project[] }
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

/** projects whose name (or folder) appears in the text as whole words */
export function mentioned(text: string, projects: Project[]): Project[] {
  const hay = norm(text)
  return eligible(projects).filter((p) =>
    namesOf(p).some((n) => {
      const words = norm(n).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
      if (words.join('').length < 3) return false
      return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[\\s_.-]*')}(?![\\p{L}\\p{N}])`, 'u').test(hay)
    })
  )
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
  return { reply: raw.reply.trim(), project: str(raw.project), repo: str(raw.repo) }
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

/** folders the user wrote: quoted, or a word starting with / or ~/ (the caller checks they exist) */
export function pathsIn(text: string, home: string): string[] {
  const quoted = [...text.matchAll(/["'`]((?:~\/|\/)[^"'`\n]+)["'`]/g)].map((m) => m[1])
  const words = text.split(/\s+/).map(trimToken).filter((t) => /^(~\/|\/)[^/]/.test(t))
  const found = (quoted.length ? quoted : words).map((t) => (t.startsWith('~/') ? join(home, t.slice(2)) : t))
  return [...new Set(found.map((p) => join(p, '.')))]
}

/** a message that only answers "which folder or repository?": the earlier request is the one to forward */
export function onlyLocator(text: string): boolean {
  const rest = text.split(/\s+/).map(trimToken).filter((t) => t && !validRepoUrl(t) && !/^(~\/|\/)/.test(t))
  return rest.length <= 4 && rest.length < text.trim().split(/\s+/).length
}

export function decideRoute(d: Decision, userTexts: string[], projects: Project[]): Route {
  const name = d.project ?? (d.repo ? repoName(d.repo) : undefined)
  if (!d.project && !d.repo) {
    return { kind: 'answer', suggest: mentioned(userTexts.at(-1) ?? '', projects) }
  }
  const hits = name ? named(name, projects) : []
  if (hits.length === 1) return { kind: 'forward', project: hits[0] }
  if (hits.length > 1) return { kind: 'ambiguous', projects: hits }
  if (!d.repo) return { kind: 'unknown', name: name! }
  const written = userTexts.flatMap(urlsIn).some((u) => bare(u) === bare(d.repo!))
  const label = name ?? 'repositório'
  return written && validRepoUrl(d.repo) ? { kind: 'unknown', name: label, repo: d.repo } : { kind: 'unknown', name: label, refused: true }
}

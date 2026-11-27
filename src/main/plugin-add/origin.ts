import { join } from 'node:path'
import { parseOrigin, type GithubOrigin } from '../skills/origin.ts'

export type AddOrigin =
  | GithubOrigin
  | { kind: 'folder'; path: string }
  | { kind: 'market'; name: string; market: string }

const BAD = { erro: 'Origem inválida: use https://github.com/dono/repo, dono/repo, nome@loja ou o caminho completo de uma pasta.' }

/** a Mac/Linux or a Windows drive path; network paths (`//x`, `\\\\x`) are left out */
const ABSOLUTE = /^(\/(?!\/)|[A-Za-z]:[\\/])/
const HOME = /^~($|[\\/])/
const MARKET = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)@([A-Za-z0-9_][A-Za-z0-9_.-]*)$/

/** What the user typed in the "add plugin" field. */
export function parseAddOrigin(input: string, home: string): AddOrigin | { erro: string } {
  // Explorer's "Copy as path" wraps the path in quotes
  const s = String(input ?? '').trim().replace(/^"(.*)"$/, '$1').trim()
  if (!s) return BAD
  if (ABSOLUTE.test(s)) return { kind: 'folder', path: s }
  if (HOME.test(s)) return { kind: 'folder', path: join(home, s.slice(2)) }
  const market = MARKET.exec(s)
  if (market) return { kind: 'market', name: market[1], market: market[2] }
  const o = parseOrigin(s)
  if ('erro' in o || o.kind !== 'github') return BAD
  // a segment starting with "-" would reach git as an option
  if ([o.owner, o.repo, o.ref, ...(o.sub?.split('/') ?? [])].some((x) => x?.startsWith('-'))) return BAD
  return o
}

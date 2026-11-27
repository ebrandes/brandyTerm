// One entry of a Claude Code marketplace: where its plugin lives.
import { posix, resolve } from 'node:path'
import { contains } from './walk.ts'
import { hasManifest, isObject, readObject, marketPath, type Json } from './read.ts'

export interface MarketEntry extends Json {
  name: string
  description?: string
  source: unknown
}

export interface Marketplace {
  entries: MarketEntry[]
  pluginRoot?: string
}

export function readMarketplace(dir: string): Marketplace | null {
  const raw = readObject(marketPath(dir))
  if (!raw || !Array.isArray(raw.plugins)) return null
  const entries = raw.plugins.filter((p): p is MarketEntry => isObject(p) && typeof p.name === 'string' && !!p.name)
  const root = isObject(raw.metadata) ? raw.metadata.pluginRoot : undefined
  return { entries, pluginRoot: typeof root === 'string' ? root : undefined }
}

export type EntrySource =
  /** a folder of the marketplace itself */
  | { kind: 'local'; dir: string }
  /** another repository, only over https */
  | { kind: 'git'; url: string; ref: string; sub?: string }

const HTTPS = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/[A-Za-z0-9_.~\/-]+$/
const SLUG = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/
const REF = /^[A-Za-z0-9_][A-Za-z0-9_.\/+-]*$/

/** Where the entry's files are; throws for anything the app won't fetch. */
export function entrySource(market: Marketplace, root: string, entry: MarketEntry): EntrySource {
  const src = entry.source
  if (typeof src === 'string') {
    const rel = market.pluginRoot && !src.startsWith('.') ? posix.join(market.pluginRoot, src) : src
    const dir = resolve(root, rel)
    // a link in the marketplace must not reach other folders; the root itself ("./") is fine
    if (!contains(root, dir)) throw new Error(`A fonte de ${entry.name} aponta para fora da loja ou não existe.`)
    return { kind: 'local', dir }
  }
  if (!isObject(src)) throw new Error(`${entry.name} não diz de onde vem.`)
  if (src.source === 'npm' || src.source === 'pip') throw new Error(`Fontes ${src.source} não são suportadas pelo app.`)
  const raw = typeof src.repo === 'string' ? src.repo : typeof src.url === 'string' ? src.url : ''
  const url = SLUG.test(raw) ? `https://github.com/${raw.replace(/\.git$/, '')}.git` : raw
  if (!HTTPS.test(url) || url.includes('..')) throw new Error(`${entry.name}: só baixo repositórios por https.`)
  const ref = String(src.sha ?? src.ref ?? 'HEAD')
  if (!REF.test(ref)) throw new Error(`${entry.name}: referência git inválida.`)
  return { kind: 'git', url, ref, sub: typeof src.path === 'string' ? src.path : undefined }
}

const EXTRA = ['name', 'description', 'version', 'author', 'skills', 'commands', 'agents', 'hooks', 'mcpServers', 'lspServers', 'monitors']

/** The manifest an entry gives a folder that has none (`strict: false` marketplaces). */
export function entryExtra(entry: MarketEntry, dir: string): Json | undefined {
  if (hasManifest(dir)) return undefined
  return Object.fromEntries(EXTRA.filter((k) => entry[k] !== undefined).map((k) => [k, entry[k]]))
}

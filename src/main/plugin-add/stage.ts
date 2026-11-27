// Brings the package to a throwaway folder and says what can be installed from it.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, join, relative, resolve, sep } from 'node:path'
import type { AddItem } from '../../shared/plugin-add.ts'
import type { AddOrigin } from './origin.ts'
import { contains, copyPackage, walkPackage } from './walk.ts'
import { frontField, hasManifest, manifestPath, marketPath, readObject, readText, type Json } from './read.ts'
import { entryExtra, entrySource, readMarketplace, type MarketEntry, type Marketplace } from './market-entry.ts'
import { download, type StageGit } from './git.ts'

export interface Loaded {
  /** the staged copy of exactly what would be installed */
  dir: string
  /** where it came from, for the review and the registry */
  origin: string
  commit?: string
  extra?: Json
  links?: string[]
}

export interface StagedItem extends AddItem {
  load(): Promise<Loaded>
}

export interface Staged {
  origin: string
  items: StagedItem[]
  dispose(): void
}

export interface StageDeps {
  /** where the throwaway folders are made */
  tmpRoot: string
  home: string
  git: StageGit
}

const NOTHING = 'Nenhum plugin ou skill encontrado (procurei plugin.json, marketplace.json e SKILL.md).'

const isPackage = (dir: string) =>
  hasManifest(dir) || existsSync(marketPath(dir)) || existsSync(join(dir, 'SKILL.md')) || skillFolders(dir).length > 0

function skillFolders(dir: string): string[] {
  const root = join(dir, 'skills')
  if (!existsSync(root) || !contains(dir, root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(root, e.name, 'SKILL.md')))
    .map((e) => e.name)
    .sort()
}

/** A folder of `root` named by the origin or by an entry; never outside it. */
function within(root: string, sub: string | undefined): string {
  if (!sub) return root
  const dir = resolve(root, sub)
  if (!contains(root, dir)) throw new Error(`A pasta ${sub} não existe no pacote ou aponta para fora dele.`)
  return dir
}

interface Context extends StageDeps {
  fresh(): string
}

/** The loader of one marketplace entry; `local` brings a folder of the marketplace into the staging. */
function entryItem(
  ctx: Context, market: Marketplace, root: string, entry: MarketEntry, key: string,
  from: { origin: string; commit?: string }, local: (dir: string) => Omit<Loaded, 'origin'>,
): StagedItem {
  const load = async (): Promise<Loaded> => {
    const src = entrySource(market, root, entry)
    if (src.kind === 'local') {
      const got = local(src.dir)
      return { origin: from.origin, commit: from.commit, ...got, extra: entryExtra(entry, got.dir) }
    }
    const clone = ctx.fresh()
    const commit = await download(ctx.git, src.url, src.ref, clone)
    walkPackage(clone)
    const dir = within(clone, src.sub)
    const origin = `${src.url}${src.sub ? ` (pasta ${src.sub})` : ''} · listado em ${from.origin}`
    return { origin, commit, dir, extra: entryExtra(entry, dir) }
  }
  return { key, name: entry.name, kind: 'plugin', description: entry.description, load }
}

/** The outside links (named relative to `base`) that were under `dir`. */
function linksUnder(base: string, dir: string, links: string[] | undefined): string[] | undefined {
  const prefix = relative(base, dir).split(sep).join('/')
  return prefix ? links?.filter((l) => l.startsWith(prefix + '/')) : links
}

/** What a folder offers: a marketplace, one plugin, one skill or a set of skills. */
function discover(ctx: Context, base: string, label: string, from: Omit<Loaded, 'dir' | 'extra'>): StagedItem[] {
  const whole = (dir: string) => async (): Promise<Loaded> => ({ ...from, dir, links: linksUnder(base, dir, from.links) })
  const market = readMarketplace(base)
  if (market?.entries.length) {
    return market.entries.map((entry, i) =>
      entryItem(ctx, market, base, entry, `m${i}`, from, (dir) => ({ dir, links: linksUnder(base, dir, from.links) })))
  }
  if (hasManifest(base)) {
    const m = readObject(manifestPath(base))
    const name = typeof m?.name === 'string' ? m.name : label
    return [{ key: 'p', name, kind: 'plugin', description: m?.description as string | undefined, load: whole(base) }]
  }
  const skill = (dir: string, fallback: string, key: string): StagedItem => {
    const text = readText(join(dir, 'SKILL.md'))
    return { key, name: frontField(text, 'name') ?? fallback, kind: 'skill', description: frontField(text, 'description'), load: whole(dir) }
  }
  if (existsSync(join(base, 'SKILL.md'))) return [skill(base, label, 's')]
  const folders = skillFolders(base)
  const each = folders.map((f, i) => skill(join(base, 'skills', f), f, `s${i}`))
  if (each.length < 2) return each
  const all: StagedItem = { key: 'all', name: label, kind: 'plugin', description: `todas as ${each.length} skills num plugin só`, load: whole(base) }
  return [all, ...each]
}

async function items(ctx: Context, o: AddOrigin): Promise<{ origin: string; items: StagedItem[] }> {
  if (o.kind === 'github') {
    const clone = ctx.fresh()
    const commit = await download(ctx.git, `https://github.com/${o.owner}/${o.repo}.git`, o.ref ?? 'HEAD', clone)
    walkPackage(clone)
    const base = within(clone, o.sub)
    const origin = `https://github.com/${o.owner}/${o.repo}${o.sub ? `/tree/${o.ref ?? 'HEAD'}/${o.sub}` : ''}`
    return { origin, items: discover(ctx, base, o.sub ? basename(base) : o.repo, { origin, commit }) }
  }
  if (o.kind === 'folder') {
    if (!existsSync(o.path) || !statSync(o.path).isDirectory()) throw new Error(`Pasta não encontrada: ${o.path}`)
    // checked before copying, so pointing at a home folder doesn't copy it
    if (!isPackage(o.path)) throw new Error(NOTHING)
    // reviewed and installed from a copy: later changes to the folder don't slip in
    const copy = ctx.fresh()
    const links = copyPackage(o.path, copy)
    return { origin: o.path, items: discover(ctx, copy, basename(resolve(o.path)), { origin: o.path, links }) }
  }
  // the store Claude Code already downloaded: only read
  const root = join(ctx.home, '.claude', 'plugins', 'marketplaces', o.market)
  const market = readMarketplace(root)
  if (!market) throw new Error(`A loja ${o.market} não está nesta máquina: cole a URL do repositório dela.`)
  const entry = market.entries.find((e) => e.name === o.name)
  if (!entry) throw new Error(`${o.name} não está na loja ${o.market}.`)
  const origin = `${o.name}@${o.market}`
  const item = entryItem(ctx, market, root, entry, 'm0', { origin }, (dir) => {
    const copy = ctx.fresh()
    return { dir: copy, links: copyPackage(dir, copy) }
  })
  return { origin, items: [item] }
}

/** Downloads or copies the package. Throws (leaving nothing behind) when there is nothing to install. */
export async function stage(origin: AddOrigin, deps: StageDeps): Promise<Staged> {
  mkdirSync(deps.tmpRoot, { recursive: true })
  const work = mkdtempSync(join(deps.tmpRoot, 'a-'))
  let n = 0
  const ctx: Context = { ...deps, fresh: () => join(work, String(n++)) }
  const dispose = () => rmSync(work, { recursive: true, force: true })
  try {
    const found = await items(ctx, origin)
    if (!found.items.length) throw new Error(NOTHING)
    // one download per item: reviewing and installing see the same copy
    const once = found.items.map((item) => {
      let loaded: Promise<Loaded> | undefined
      const load = () => (loaded ??= item.load().catch((err) => {
        loaded = undefined
        throw err
      }))
      return { ...item, load }
    })
    return { origin: found.origin, items: once, dispose }
  } catch (err) {
    dispose()
    throw err
  }
}

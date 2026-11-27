// The "add plugin" conversation: analyze → review → explicit confirmation → install.
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import type { AddReply, AddReview, AnalyzeReply, InspectReply, ScanReply } from '../../shared/plugin-add.ts'
import type { ScanResult } from '../security.ts'
import { parseAddOrigin } from './origin.ts'
import { stage, type Loaded, type Staged, type StagedItem } from './stage.ts'
import { inventory } from './inventory.ts'
import { installAdded } from './store.ts'
import type { StageGit } from './git.ts'

export interface SessionDeps {
  userData: string
  home: string
  git: StageGit
  /** plugin names that can't be taken */
  reserved(): ReadonlySet<string>
  /** the optional Claude Security pass */
  scan(dir: string): Promise<ScanResult>
  now?: () => number
  ttlMs?: number
}

interface Reviewed {
  item: StagedItem
  loaded: Loaded
  review: AddReview
  blocked?: boolean
}

interface Pending {
  staged: Staged
  born: number
  reviewed: Map<string, Reviewed>
  /** downloads and scans reading the staging right now */
  busy: number
  dead: boolean
}

export interface InstallArgs {
  token: string
  key: string
  confirmed: boolean
  force?: boolean
}

const EXPIRED = 'Esta análise expirou: analise a origem de novo.'
const message = (err: unknown) => (err instanceof Error ? err.message : String(err))
const SERIOUS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']

function summary(r: ScanResult): string {
  if (!r.ok) return `A revisão não terminou: ${r.error ?? 'sem relatório'}`
  const parts = SERIOUS.filter((k) => r.counts[k]).map((k) => `${r.counts[k]} ${k}`)
  const found = parts.length ? parts.join(', ') : 'nenhum achado'
  return r.report ? `${found}. Relatório: ${r.report}` : found
}

export function createAddSession(deps: SessionDeps) {
  const tmpRoot = join(deps.userData, 'plugin-staging')
  // copies left by a run that was closed mid-review
  rmSync(tmpRoot, { recursive: true, force: true })
  const pending = new Map<string, Pending>()
  const now = deps.now ?? Date.now
  const ttl = deps.ttlMs ?? 60 * 60 * 1000

  const release = (p: Pending) => {
    if (p.dead && p.busy === 0) p.staged.dispose()
  }
  const cancel = (token: string): void => {
    const p = pending.get(token)
    if (!p) return
    pending.delete(token)
    p.dead = true
    release(p)
  }
  const live = (token: string): Pending | undefined => {
    for (const [t, p] of pending) if (p.busy === 0 && now() - p.born > ttl) cancel(t)
    return pending.get(token)
  }
  const holding = async <T>(p: Pending, work: () => Promise<T>): Promise<T> => {
    p.busy++
    try {
      return await work()
    } finally {
      p.busy--
      release(p)
    }
  }

  async function inspect(token: string, key: string): Promise<InspectReply> {
    const p = live(token)
    const item = p?.staged.items.find((i) => i.key === key)
    if (!p || !item) return { ok: false, erro: EXPIRED }
    try {
      return await holding(p, async () => {
        const known = p.reviewed.get(key)
        if (known) return { ok: true as const, review: known.review }
        const loaded = await item.load()
        if (p.dead) return { ok: false as const, erro: EXPIRED }
        const found = inventory(loaded.dir, { name: item.name, skill: item.kind === 'skill', extra: loaded.extra, links: loaded.links })
        const review: AddReview = { key, origin: loaded.origin, commit: loaded.commit, inventory: found }
        p.reviewed.set(key, { item, loaded, review })
        return { ok: true as const, review }
      })
    } catch (err) {
      return { ok: false, erro: message(err) }
    }
  }

  async function analyze(input: string): Promise<AnalyzeReply> {
    const origin = parseAddOrigin(input, deps.home)
    if ('erro' in origin) return { ok: false, erro: origin.erro }
    let staged: Staged
    try {
      staged = await stage(origin, { tmpRoot, home: deps.home, git: deps.git })
    } catch (err) {
      return { ok: false, erro: message(err) }
    }
    const token = randomUUID()
    pending.set(token, { staged, born: now(), reviewed: new Map(), busy: 0, dead: false })
    const items = staged.items.map(({ key, name, kind, description }) => ({ key, name, kind, description }))
    if (items.length > 1) return { ok: true, analysis: { token, origin: staged.origin, items } }
    const one = await inspect(token, items[0].key)
    if (!one.ok) {
      cancel(token)
      return one
    }
    return { ok: true, analysis: { token, origin: staged.origin, items, review: one.review } }
  }

  async function scan(token: string, key: string): Promise<ScanReply> {
    const p = live(token)
    const found = p?.reviewed.get(key)
    if (!p || !found) return { ok: false, blocked: true, summary: EXPIRED }
    // until a report says otherwise, a started scan counts as blocking
    found.blocked = true
    const r = await holding(p, () =>
      deps.scan(found.loaded.dir).catch((err): ScanResult => ({ ok: false, counts: {}, blocked: true, error: message(err) })))
    found.blocked = r.blocked || !r.ok
    return { ok: r.ok, blocked: found.blocked, summary: summary(r) }
  }

  function install({ token, key, confirmed, force }: InstallArgs): AddReply {
    const p = live(token)
    if (!p) return { ok: false, erro: EXPIRED }
    const found = p.reviewed.get(key)
    if (!found) return { ok: false, erro: 'Revise o conteúdo do item antes de instalar.' }
    if (confirmed !== true) return { ok: false, erro: 'A instalação precisa da sua confirmação.' }
    if (p.busy) return { ok: false, erro: 'Espere a revisão terminar.' }
    if (found.blocked && force !== true) {
      return { ok: false, erro: 'A revisão de segurança bloqueou este pacote: confirme "Instalar mesmo assim".' }
    }
    const { item, loaded } = found
    try {
      const done = installAdded(deps.userData, {
        dir: loaded.dir, name: found.review.inventory.name || item.name, kind: item.kind,
        origin: loaded.origin, commit: loaded.commit, extra: loaded.extra,
      }, deps.reserved())
      cancel(token)
      return { ok: true, id: done.id }
    } catch (err) {
      return { ok: false, erro: message(err) }
    }
  }

  return { analyze, inspect, scan, install, cancel, disposeAll: () => [...pending.keys()].forEach(cancel) }
}

export type AddSession = ReturnType<typeof createAddSession>

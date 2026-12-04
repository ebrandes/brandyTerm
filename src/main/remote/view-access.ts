// What a paired device may view on this machine's disk: files of visible projects, and of folders its user granted.
// Nothing else, never ~/notas/Vivo, dot folders, app data or hidden projects, even inside a granted folder.
// Every call checks again: grants are revoked and projects hidden while a file is being read. Pure: no Electron.
import { realpathSync, statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep, win32 } from 'node:path'
import type { Project } from '../../shared/types.ts'
import type { ResolvedPath } from '../../shared/file-links.ts'
import { VIEW_CHUNK, isViewRoot, viewKind, type ViewChunk, type ViewLocation, type ViewRoot, type ViewStat } from '../../shared/remote/view.ts'
import { lost, reacher, vivoDirs } from '../adapters/antigravity-vivo.ts'
import { resolveInside } from '../artifact-read.ts'
import { cleanPath } from '../file-links.ts'
import { inside } from '../paths.ts'
import { FORBIDDEN, assertOpenable, chain, fsIdentity, resolved, type Identity } from './folder-guard.ts'
import { HIDDEN } from './host-filter.ts'
import { hiddenFromRemote } from './hidden.ts'
import { mimeOf } from './mime.ts'
import { refusal } from './view-refusal.ts'
import { surePath } from '../../shared/path-detect.ts'
import type { Grant, ViewGrants } from './view-grants.ts'

export const NOT_GRANTED = 'Pasta não liberada'
const MISSING = 'Arquivo não encontrado'
const INVALID = 'Pedido inválido'
const MAX_PATHS = 100
/** system folders of the home that hold other programs' data (browser profiles, keychains) */
const HOME_DATA = ['AppData', 'Library']

export interface ViewDeps {
  projects: () => Project[]
  grants: ViewGrants
  /** app.getPath('userData'): state, trust store and keys live there */
  userData: () => string
  home?: () => string
  identity?: Identity
  /** whether ~/notas/Vivo cannot be located (injected by tests) */
  vivoLost?: (home: string) => boolean
}

/** a folder reads start from; `bases` are the spellings a typed path may use for it */
interface Base { root: ViewRoot; dir: string; bases: string[] }

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const dotted = (path: string): boolean => path.split(/[\\/]/).some(c => c.startsWith('.'))
/** long names and real case, as the disk has them: on Windows `SSH~1` must not pass for something other than `.ssh` */
const canonical = (path: string): string | null => {
  try { return realpathSync.native(path) } catch { return null }
}

/** `rel` must name something below the root, in plain components: nothing absolute, upward or hidden. */
function checkRel(rel: unknown): string {
  const bad = typeof rel !== 'string' || !rel || rel.length > 1024 || /[\x00-\x1f]/.test(rel) ||
    posix.isAbsolute(rel) || win32.isAbsolute(rel) || /^[a-z]:/i.test(rel) ||
    (process.platform === 'win32' && rel.includes(':')) || dotted(rel)
  if (bad) throw new Error(FORBIDDEN)
  return rel as string
}

export function viewAccess(deps: ViewDeps) {
  const home = deps.home ?? homedir
  const identity = deps.identity ?? fsIdentity
  const vivoLost = deps.vivoLost ?? ((h: string) => !!lost(h))

  const hiddenPaths = (): string[] => deps.projects().filter(p => p.remoteHidden && p.path).map(p => p.path as string)

  const visibleProjects = (): Project[] => {
    const hidden = hiddenFromRemote(home())
    return deps.projects().filter(p => !p.demo && p.path && !hidden(p))
  }

  const projectBase = (p: Project): Base => {
    const dir = canonical(p.path as string) ?? resolve(p.path as string)
    return { root: { projectId: p.id }, dir, bases: [resolve(p.path as string), dir] }
  }

  /** still the very folder that was granted */
  const stands = (g: Grant): boolean => canonical(g.dir) === g.dir && identity(g.dir) === g.identity

  const grantBase = (g: Grant): Base => ({ root: { grantId: g.id }, dir: g.dir, bases: [g.dir, g.asked] })

  const allBases = (deviceId: string): Base[] =>
    [...visibleProjects().map(projectBase), ...deps.grants.list(deviceId).filter(stands).map(grantBase)]

  const baseOf = (deviceId: string, root: unknown): Base => {
    if (!isViewRoot(root)) throw new Error(FORBIDDEN)
    if ('projectId' in root) {
      const p = visibleProjects().find(x => x.id === root.projectId)
      if (!p) throw new Error(HIDDEN)
      return projectBase(p)
    }
    const g = deps.grants.list(deviceId).find(x => x.id === root.grantId)
    if (!g || !stands(g)) throw new Error(NOT_GRANTED)
    return grantBase(g)
  }

  /** The real path of `rel` under `base`, after every check. Throws the user-facing message. */
  const fileIn = (base: Base, rel: unknown): string => {
    const safe = checkRel(rel)
    if (vivoLost(home())) throw new Error(HIDDEN)
    const found = resolveInside(base.dir, safe)
    const abs = found && canonical(found)
    if (!abs || !inside(base.dir, abs)) throw new Error(MISSING)
    if (dotted(relative(base.dir, abs))) throw new Error(FORBIDDEN)
    const forbidden = new Map<string, string>()
    const deny = (dir: string, message: string): void => {
      const id = identity(resolved(dir))
      if (id) forbidden.set(id, message)
    }
    for (const dir of [...hiddenPaths(), ...vivoDirs(home())]) deny(dir, HIDDEN)
    deny(deps.userData(), FORBIDDEN)
    for (const step of chain(abs)) {
      const message = forbidden.get(identity(step) ?? '')
      if (message) throw new Error(message)
    }
    if (reacher(home())(abs)) throw new Error(HIDDEN)
    return abs
  }

  /** The real folder when it may be granted. This list is the boundary: a paired device confirms its own requests. */
  const grantable = (path: string): string => {
    const h = home()
    if (vivoLost(h)) throw new Error(HIDDEN)
    const real = canonical(path)
    let isDir = false
    try { isDir = !!real && statSync(real).isDirectory() } catch { /* gone */ }
    if (!real || !isDir) throw new Error('Não é uma pasta')
    const reaches = reacher(h)
    if (reaches(path) || reaches(real)) throw new Error(HIDDEN)
    assertOpenable(real, { userData: deps.userData(), home: h, hidden: [...hiddenPaths(), ...vivoDirs(h)] }, identity)
    const ids = new Set(chain(real).map(identity))
    for (const name of HOME_DATA) {
      const id = identity(resolved(join(h, name)))
      if (id && ids.has(id)) throw new Error(FORBIDDEN)
    }
    return real
  }

  const typedPath = (raw: unknown): string => {
    const clean = cleanPath(raw, home())
    if (!clean || !isAbsolute(clean)) throw new Error(`${FORBIDDEN}: use o caminho completo de um arquivo local`)
    return clean
  }

  /** where `clean` sits among the allowed folders, comparing text only */
  const within = (bases: Base[], clean: string): { base: Base; rel: string } | null => {
    for (const base of bases) {
      const from = base.bases.find(b => inside(b, clean))
      if (from) return { base, rel: relative(from, clean).split(sep).join('/') }
    }
    return null
  }

  const describe = (base: Base, rel: string): ViewStat => {
    const abs = fileIn(base, rel)
    const s = statSync(abs)
    return { size: s.size, mime: mimeOf(abs), mtime: s.mtimeMs }
  }

  return {
    locate(deviceId: string, arg: unknown): ViewLocation {
      const clean = typedPath(obj(arg).path)
      const hit = within(allBases(deviceId), clean)
      if (!hit) {
        if (dotted(clean)) throw new Error(FORBIDDEN)
        // the disk is not looked at: whether the file exists is not told before the folder is granted
        return { needsGrant: dirname(clean) }
      }
      const { size, mime } = describe(hit.base, hit.rel)
      return { root: hit.base.root, rel: hit.rel, size, mime, kind: viewKind(mime) }
    },

    /** The paths a thread's messages name, as links: relative ones start at the project, then at folders cited before. */
    resolveMany(deviceId: string, arg: unknown): (ResolvedPath | null)[] {
      const { projectId, paths } = obj(arg)
      if (!Array.isArray(paths)) return []
      const list = paths.slice(0, MAX_PATHS)
      const project = visibleProjects().find(p => p.id === projectId)
      if (!project) return list.map(() => null)
      const own = projectBase(project)
      const bases = allBases(deviceId)
      const cited: string[] = []

      const confirm = (path: string): ResolvedPath | null => {
        const hit = within(bases, path)
        if (!hit) return null
        try {
          if (viewKind(describe(hit.base, hit.rel).mime) === 'other') return null
        } catch { return null }
        cited.unshift(dirname(path))
        return { path, kind: 'file', canOpen: false, remote: {} }
      }
      /** a link that says why it cannot be viewed, instead of passing for a missing file */
      const blocked = (path: string, reason: string): ResolvedPath => ({ path, kind: 'file', canOpen: false, remote: { blocked: reason } })

      return list.map(raw => {
        const clean = cleanPath(raw, home())
        if (!clean) return null
        // a reason is given only to what is unmistakably a path, as a missing mark would be
        const sure = surePath(String(raw))
        if (!isAbsolute(clean)) {
          if (clean.split(sep).includes('..')) return null
          const why = refusal(clean, home(), clean)
          if (why) return sure ? blocked(clean, why) : null
          for (const dir of [own.dir, ...new Set(cited)]) {
            const found = confirm(join(dir, clean))
            if (found) return found
          }
          return null
        }
        const hit = within(bases, clean)
        const why = refusal(clean, home(), hit?.rel)
        if (why) return sure ? blocked(clean, why) : null
        if (hit) return confirm(clean)
        cited.unshift(dirname(clean))
        return { path: clean, kind: 'file', canOpen: false, remote: { needsGrant: true } }
      })
    },

    /** `path` is the folder shown in the confirmation: what was confirmed is what gets granted. */
    grant(deviceId: string, arg: unknown): { grantId: string; dir: string } {
      const asked = typedPath(obj(arg).path)
      if (dotted(asked)) throw new Error(FORBIDDEN)
      const dir = grantable(asked)
      const id = identity(dir)
      if (!id) throw new Error(FORBIDDEN)
      const g = deps.grants.add({ dir, asked, identity: id, deviceId })
      return { grantId: g.id, dir: g.dir }
    },

    stat(deviceId: string, arg: unknown): ViewStat {
      const { root, rel } = obj(arg)
      return describe(baseOf(deviceId, root), rel as string)
    },

    async read(deviceId: string, arg: unknown): Promise<ViewChunk> {
      const { root, rel, start, len } = obj(arg)
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(len)) throw new Error(INVALID)
      const from = start as number
      const wanted = len as number
      if (from < 0 || wanted < 1 || wanted > VIEW_CHUNK) throw new Error(INVALID)
      const abs = fileIn(baseOf(deviceId, root), rel)
      const handle = await open(abs, 'r').catch(() => { throw new Error(`${MISSING}: ${basename(abs)}`) })
      try {
        const { size } = await handle.stat()
        const data = new Uint8Array(Math.max(0, Math.min(wanted, size - from)))
        let got = 0
        while (got < data.length) {
          const { bytesRead } = await handle.read(data, got, data.length - got, from + got)
          if (!bytesRead) break
          got += bytesRead
        }
        return { data: data.subarray(0, got), size, mime: mimeOf(abs) }
      } finally {
        await handle.close()
      }
    }
  }
}

export type ViewAccess = ReturnType<typeof viewAccess>

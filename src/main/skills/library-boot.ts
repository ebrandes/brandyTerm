// The library download at startup: when the clone is missing it runs in the background, once at a
// time. It clones into a side folder and renames it only when whole, so a failed or killed download
// never passes for a library; the next opening tries again.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export type AsyncGit = (args: string[], cwd: string) => Promise<{ code: number; out: string }>

/** Git without blocking the app: no shell, no credential prompt or window, gives up after two minutes. */
export const backgroundGit: AsyncGit = (args, cwd) =>
  new Promise((resolve) => {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
    execFile('git', args, { cwd, env, timeout: 120_000, windowsHide: true }, (e, out, err) =>
      resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: `${out}${err}`.trim() || (e?.message ?? '') }))
  })

export type LibraryState = { status: 'falta' | 'baixando' | 'pronto' } | { status: 'erro'; motivo: string }

export function downloadReason(out: string): string {
  if (/ENOENT/.test(out)) return 'git não encontrado'
  if (/authentication failed|could not read (username|password)|repository not found|permission denied \(publickey\)/i.test(out)) return 'sem acesso ao repositório'
  if (/could not resolve|unable to access|failed to connect|timed out|connection (refused|reset)/i.test(out)) return 'sem rede ou GitHub inacessível'
  const lines = out.split(/\r?\n/).filter((l) => l.trim())
  const line = lines.find((l) => /^(fatal|error):/.test(l)) ?? lines.at(-1)
  return line ? line.slice(0, 160) : 'o git não terminou'
}

/** What the skills panel says about the library; `cloned` and `catalogError` come from the disk. */
export function libraryNotice(s: LibraryState, cloned: boolean, catalogError?: string): { aviso?: string; baixando?: boolean } {
  if (s.status === 'baixando') return { aviso: 'Baixando biblioteca…', baixando: true }
  if (catalogError) return { aviso: `${catalogError}: o painel mostra só o que está instalado.` }
  if (cloned) return {}
  if (s.status === 'erro') return { aviso: `Biblioteca ainda não baixada (${s.motivo}). O app tenta de novo na próxima abertura; ou rode /skill-init.` }
  return { aviso: 'Biblioteca ainda não baixada: rode /skill-init para baixar.' }
}

export interface LibraryBootDeps {
  /** where the clone lives */
  dir: string
  /** the repository to clone; throws when the setting is invalid */
  url(): string
  git?: AsyncGit
  /** the state changed: the panels re-read */
  changed(): void
}

export interface LibraryBoot {
  state(): LibraryState
  /** downloads the library when absent; a call during a download gets that same one */
  ensure(): Promise<void>
  /** the download in progress, or null */
  pending(): Promise<void> | null
}

const cloned = (dir: string) => existsSync(join(dir, '.git'))

/** Puts the finished clone in place. Whatever else sits at `dir` is moved aside, never deleted. */
function adopt(side: string, dir: string): void {
  if (existsSync(dir)) {
    if (readdirSync(dir).length) renameSync(dir, `${dir}-antiga-${Date.now()}`)
    else rmdirSync(dir)
  }
  renameSync(side, dir)
}

export function createLibraryBoot(d: LibraryBootDeps): LibraryBoot {
  let state: LibraryState = { status: cloned(d.dir) ? 'pronto' : 'falta' }
  let running: Promise<void> | null = null
  const set = (s: LibraryState) => {
    state = s
    d.changed()
  }
  const side = `${d.dir}-baixando`
  const discard = () => rm(side, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})

  async function download(url: string): Promise<LibraryState> {
    try {
      const parent = dirname(d.dir)
      mkdirSync(parent, { recursive: true })
      await rm(side, { recursive: true, force: true, maxRetries: 3 })
      const r = await (d.git ?? backgroundGit)(['clone', '--depth', '50', url, side], parent)
      if (!cloned(d.dir)) {
        if (r.code !== 0) return { status: 'erro', motivo: downloadReason(r.out) }
        adopt(side, d.dir)
      }
      return { status: 'pronto' }
    } catch (e) {
      return cloned(d.dir) ? { status: 'pronto' } : { status: 'erro', motivo: downloadReason(e instanceof Error ? e.message : String(e)) }
    } finally {
      await discard()
    }
  }

  function ensure(): Promise<void> {
    if (running) return running
    if (cloned(d.dir)) {
      state = { status: 'pronto' }
      return Promise.resolve()
    }
    let url: string
    try {
      url = d.url()
    } catch {
      set({ status: 'erro', motivo: 'biblioteca inválida nas configurações' })
      return Promise.resolve()
    }
    running = download(url).then((s) => {
      running = null
      set(s)
    })
    set({ status: 'baixando' })
    return running
  }

  return { state: () => state, ensure, pending: () => running }
}

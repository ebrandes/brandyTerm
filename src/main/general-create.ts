// A new project from the general chat: which folder may become one, and making it. Checked when
// proposed and again when confirmed. Nothing is ever written or deleted inside the folder.
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { follow, lost, reacher } from './adapters/antigravity-vivo.ts'
import { inNotes } from './general-actions.ts'

export interface CreateDirs {
  home: string
  /** the app's own data folder */
  userData: string
}

type Refused = { error: string }

/** what the system leaves in a folder that is still empty for the user */
const JUNK = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])

// macOS and Windows ignore case by default
const fold = (p: string) => p.normalize('NFC').toLowerCase()
const under = (path: string, dir: string) => fold(path).startsWith(fold(dir.endsWith(sep) ? dir : dir + sep))
const within = (path: string, dir: string) => fold(path) === fold(dir) || under(path, dir)

/** the real folder a new project would use; `exists`: it is already there, and empty */
export function checkCreate(path: string, { home, userData }: CreateDirs): { path: string; exists: boolean } | Refused {
  const no = (why: string): Refused => ({ error: `Não posso criar um projeto em ${path}: ${why}.` })
  if (!isAbsolute(path)) return no('informe o caminho completo da pasta')
  const raw = resolve(path)
  const real = follow(raw)
  const realHome = follow(home)
  if (real === undefined || realHome === undefined) return no('não consegui examinar a pasta')
  if (!under(real, realHome)) return no('a pasta precisa ficar dentro da sua pasta pessoal')
  const parts = relative(fold(realHome), fold(real)).split(sep)
  if (parts.some((s) => s.startsWith('.'))) return no('pastas ocultas (começadas com ponto) não são aceitas')
  if (parts[0] === 'library' || parts[0] === 'appdata') return no('é uma pasta do sistema')
  const data = follow(userData) ?? resolve(userData)
  if (within(real, data) || within(data, real)) return no('é a pasta de dados do BrandyTerm')
  const unknown = lost(home)
  if (unknown) return no('não consegui garantir que ela não leva a ~/notas/Vivo')
  const reaches = reacher(home)
  const notes = follow(join(home, 'notas'))
  if (inNotes(raw, home) || inNotes(real, realHome) || (notes && within(real, notes)) || reaches(raw) || reaches(real)) {
    return no('as suas notas (~/notas) não podem ser alcançadas pelo chat geral')
  }
  try {
    if (!statSync(real).isDirectory()) return no('já existe um arquivo com esse nome')
    if (readdirSync(real).some((f) => !JUNK.has(f.toLowerCase()))) {
      return no('a pasta já tem conteúdo. Informe o caminho completo de uma pasta nova ou vazia')
    }
    return { path: real, exists: true }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { path: real, exists: false }
    return no('não consegui examinar a pasta')
  }
}

/** makes the folder, or takes the empty one; checked again afterwards, in case the disk changed */
export function createFolder(path: string, dirs: CreateDirs): { path: string } | Refused {
  const before = checkCreate(path, dirs)
  if ('error' in before) return before
  try {
    mkdirSync(before.path, { recursive: true })
  } catch (e) {
    return { error: `Não consegui criar a pasta ${before.path}: ${e instanceof Error ? e.message : String(e)}` }
  }
  const after = checkCreate(before.path, dirs)
  return 'error' in after ? after : { path: after.path }
}

// Plugins installed by the app: copies under userData, with a registry. ~/.claude is never touched.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ADDED_MARKET } from '../../shared/plugin-add.ts'
import { inside } from '../paths.ts'
import { copyPackage } from './walk.ts'
import { frontField, hasManifest, manifestPath, readObject, readText, type Json } from './read.ts'

export interface AddedRecord {
  id: string
  nome: string
  origem: string
  commit?: string
  instaladoEm: string
}
export type AddedPlugin = AddedRecord & { dir: string }

export interface InstallInput {
  /** the staged copy that was reviewed */
  dir: string
  name: string
  kind: 'plugin' | 'skill'
  origin: string
  commit?: string
  extra?: Json
}

const NAME = /^[a-z0-9][a-z0-9-]*$/

export const addedRoot = (userData: string) => join(userData, 'added-plugins')
const registryFile = (userData: string) => join(addedRoot(userData), 'registry.json')

/** A name safe as a folder, an id and a CLI argument; null when nothing is left of it. */
export function sanitizeName(name: string): string | null {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 64).replace(/-+$/, '')
  return s || null
}

function readRegistry(userData: string): AddedRecord[] {
  const file = registryFile(userData)
  if (!existsSync(file)) return []
  const raw: unknown = (() => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return null
    }
  })()
  if (!Array.isArray(raw)) throw new Error(`O registro de plugins instalados está ilegível: ${file}`)
  // the id decides which folder is loaded and removed: only well-formed ones count
  return raw.filter((r) => r && NAME.test(r.nome) && r.id === `${r.nome}@${ADDED_MARKET}`)
}

function writeRegistry(userData: string, list: AddedRecord[]): void {
  const file = registryFile(userData)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.tmp', JSON.stringify(list, null, 2) + '\n')
  renameSync(file + '.tmp', file)
}

export function listAdded(userData: string): AddedPlugin[] {
  try {
    return readRegistry(userData).map((r) => ({ ...r, dir: join(addedRoot(userData), r.nome) }))
  } catch {
    return []
  }
}

/** The staged package laid out as a plugin in `to`, with a plugin.json named `name`. */
function layOut(input: InstallInput, name: string, to: string): void {
  if (input.kind === 'skill') {
    copyPackage(input.dir, join(to, 'skills', name))
    const description = frontField(readText(join(input.dir, 'SKILL.md')), 'description')
    return writeManifest(to, { name, version: '1.0.0', description })
  }
  copyPackage(input.dir, to)
  if (!hasManifest(to)) return writeManifest(to, { version: '1.0.0', ...input.extra, source: undefined, strict: undefined, name })
  const own = readObject(manifestPath(to))
  if (!own) throw new Error('O plugin.json do pacote está ilegível.')
  if (own.name !== name) writeManifest(to, { ...own, name })
}

function writeManifest(dir: string, manifest: Json): void {
  mkdirSync(dirname(manifestPath(dir)), { recursive: true })
  writeFileSync(manifestPath(dir), JSON.stringify(manifest, null, 2) + '\n')
}

/** `reserved` holds the names of the plugins the app and Claude Code already have. */
export function installAdded(userData: string, input: InstallInput, reserved: ReadonlySet<string>): AddedPlugin {
  const name = sanitizeName(input.name)
  if (!name) throw new Error(`Nome de pacote inválido: ${input.name}`)
  const registry = readRegistry(userData)
  if (registry.some((r) => r.nome === name)) throw new Error(`${name} já está instalado: remova antes de instalar de novo.`)
  // two plugins with one name would answer the same /name:command
  if (reserved.has(name)) throw new Error(`Já existe um plugin chamado ${name} neste app ou no Claude Code.`)
  const root = addedRoot(userData)
  const dest = join(root, name)
  if (!inside(root, dest)) throw new Error(`Nome de pacote inválido: ${input.name}`)
  mkdirSync(root, { recursive: true })
  const partial = mkdtempSync(join(root, '.novo-'))
  try {
    layOut(input, name, partial)
    rmSync(dest, { recursive: true, force: true })
    renameSync(partial, dest)
  } finally {
    rmSync(partial, { recursive: true, force: true })
  }
  const record: AddedRecord = {
    id: `${name}@${ADDED_MARKET}`, nome: name, origem: input.origin, commit: input.commit,
    instaladoEm: new Date().toISOString(),
  }
  writeRegistry(userData, [...registry, record])
  return { ...record, dir: dest }
}

export function removeAdded(userData: string, id: string): void {
  const registry = readRegistry(userData)
  const record = registry.find((r) => r.id === id)
  if (!record) throw new Error(`${id} não foi instalado pelo app.`)
  const root = addedRoot(userData)
  const dir = join(root, record.nome)
  if (!inside(root, dir)) throw new Error(`${id} aponta para fora da pasta de plugins.`)
  // Windows can hold a file open for a moment after a thread used it
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  writeRegistry(userData, registry.filter((r) => r !== record))
}

// Skills every project gets unless it turns them off. They behave as `sempre` items of the library
// catalog, and are also on for projects without a list, with or without a library.
import type { CatalogItem } from '../../shared/types.ts'

export const DEFAULT_ON: CatalogItem[] = [
  { id: 'mattpocock-skills@mattpocock', tipo: 'plugin', descricao: 'Skills de engenharia do Matt Pocock (TDD, revisão de código, diagnóstico, design).', tags: [], sempre: true, loja: 'mattpocock/skills' }
]

const isDefault = (id: string) => DEFAULT_ON.some((d) => d.id === id)
const plain = (id: string) => id.split('#')[0]

/** The catalog plus the defaults; a catalog entry of a default keeps its fields and is `sempre`. */
export function withDefaults(itens: CatalogItem[]): CatalogItem[] {
  const merged = itens.map((i) => (isDefault(i.id) ? { ...i, sempre: true, loja: i.loja ?? DEFAULT_ON.find((d) => d.id === i.id)!.loja } : i))
  return [...merged, ...DEFAULT_ON.filter((d) => !itens.some((i) => i.id === d.id))]
}

/** The choice saved in thread-plugins.json; `off` holds defaults turned off in the global panel. */
export interface Choice {
  on: string[]
  off: string[]
}

export interface Install {
  id: string
  scope: 'user' | 'project'
  projectPath?: string
}

/** On for threads of projects without a list. A default counts for its user-wide install. */
export function chosen(f: Install, c: Choice): boolean {
  return c.on.includes(f.id) || (f.scope === 'user' && isDefault(f.id) && !c.off.includes(f.id))
}

export function fallbackInstalls<T extends Install>(found: T[], c: Choice, projectPath: string | null): T[] {
  return found.filter((f) => chosen(f, c) && (!f.projectPath || f.projectPath === projectPath))
}

/** Plain ids on for a project without a list; a default that isn't installed is in, so the panel shows it as missing. */
export function fallbackIds(found: Install[], c: Choice, projectPath: string): Set<string> {
  const ids = fallbackInstalls(found, c, projectPath).map((f) => plain(f.id))
  const absent = DEFAULT_ON.filter((d) => !c.off.includes(d.id) && !found.some((f) => plain(f.id) === d.id))
  return new Set([...ids, ...absent.map((d) => d.id)])
}

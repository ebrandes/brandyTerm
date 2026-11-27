import { lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CONFIG_NAMES, isRepoRoot, lookedAt } from './antigravity-config.ts'
import { follow, lost, reacher, vivoLinkBlock } from './antigravity-vivo.ts'

/**
 * agy looks beyond the folder of the thread: from the git root it loads AGENTS.md, GEMINI.md and
 * .agents/rules as text, which no deny rule covers. The Vivo block has to see what agy sees.
 */

/** loaded as text from the folder and from the ones above it */
const INSTRUCTIONS = ['AGENTS.md', 'GEMINI.md']

const isShortcut = (path: string): boolean => {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

export async function workspaceVivoBlock(cwd: string, home: string = homedir()): Promise<string | undefined> {
  const unknown = lost(home)
  if (unknown) return unknown
  const reaches = reacher(home)
  const leads = (path: string) => {
    const target = follow(path)
    return target === undefined || reaches(target)
  }
  const refuse = (path: string) =>
    `Antigravity não roda nesta pasta: ${path} leva, ou não dá para garantir que não leva, a ~/notas/Vivo`

  const dirs = lookedAt(cwd)
  const root = dirs.find(isRepoRoot)
  if (root) {
    // not measured whether agy takes the whole repository as its workspace, so it counts as one
    if (reaches(root)) {
      return `Antigravity não roda nesta pasta: o repositório git em ${root} é, está dentro ou contém ~/notas/Vivo`
    }
    return vivoLinkBlock(root, home)
  }

  const linked = await vivoLinkBlock(cwd, home)
  if (linked) return linked
  // without git the folders above hold too much to scan: only what agy may load from them
  for (const dir of dirs.slice(1)) {
    for (const name of INSTRUCTIONS) {
      const path = join(dir, name)
      if (isShortcut(path) && leads(path)) return refuse(path)
    }
    for (const name of CONFIG_NAMES) {
      const config = join(dir, name)
      if (isShortcut(config) && leads(config)) return refuse(config)
      const inside = await vivoLinkBlock(config, home)
      if (inside) return inside
    }
  }
  return undefined
}

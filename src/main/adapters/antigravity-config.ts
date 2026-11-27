import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/**
 * agy 1.5.18 runs the hooks and MCP servers a project defines, in spite of --sandbox, plan mode
 * and the deny rules (docs/plans/2026-11-26-antigravity-spike.md). Such a project is refused.
 */

const CONFIG_DIR = /^[._]agents?$/i
/** also opened by name: the disk folds characters the expression does not (".agent\u017f") */
export const CONFIG_NAMES = ['.agents', '.agent', '_agents', '_agent']
/** text only: nothing here starts a process */
const TEXT_DIRS = ['skills', 'rules', 'workflows']
const harmless = (name: string) => TEXT_DIRS.includes(name.toLowerCase()) || /\.md$/i.test(name) || name === '.DS_Store'

/** names in a folder; undefined when it cannot tell what is there */
function list(dir: string): string[] | undefined {
  try {
    return readdirSync(dir)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' || code === 'ENOTDIR' ? [] : undefined
  }
}

/** a real repository, not just something called .git */
export function isRepoRoot(dir: string): boolean {
  const marker = join(dir, '.git')
  try {
    const s = statSync(marker)
    // a worktree has a file that points at its repository data
    const data = s.isDirectory() ? marker : s.isFile() ? /^gitdir: (.+)$/m.exec(readFileSync(marker, 'utf8'))?.[1] : undefined
    return !!data && existsSync(join(resolve(dir, data), 'HEAD'))
  } catch {
    return false
  }
}

/**
 * Where agy looks: the folder and the ones above it up to the git root. Without git it was not
 * measured, so every folder above counts.
 */
export function lookedAt(cwd: string): string[] {
  let start = resolve(cwd)
  try {
    start = realpathSync.native(start)
  } catch {
    // a missing folder fails later, when agy starts in it
  }
  const dirs = [start]
  for (let dir = start; !isRepoRoot(dir); ) {
    const up = dirname(dir)
    if (up === dir) break
    dirs.push((dir = up))
  }
  return dirs
}

export function projectConfigBlock(cwd: string): string | undefined {
  const refuse = (path: string) =>
    `Antigravity não roda nesta pasta: o agy executa comandos definidos no projeto (hooks, MCP, plugins), mesmo em só leitura. Retire ou renomeie ${path}`
  for (const dir of lookedAt(cwd)) {
    const names = list(dir)
    if (!names) return refuse(dir)
    for (const name of new Set([...names.filter((n) => CONFIG_DIR.test(n)), ...CONFIG_NAMES])) {
      const config = join(dir, name)
      const inside = list(config)
      if (!inside) return refuse(config)
      const bad = inside.find((n) => !harmless(n))
      if (bad) return refuse(join(config, bad))
    }
  }
  return undefined
}

// An installer adds folders to PATH for programs started later. This process keeps the PATH it was
// born with, so it takes the new folders itself: only its own environment, no setting of the user.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { loginPath, resetShellPathCache } from './connectors/shell-path.ts'

export interface PathRefresh {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  /** Mac and Linux: the PATH a new login shell would have */
  login?: () => Promise<string>
  exists?: (dir: string) => boolean
}

const freshLogin = () => {
  resetShellPathCache()
  return loginPath()
}

/** Windows: where the official installers put the CLIs */
function windowsDirs(env: NodeJS.ProcessEnv): string[] {
  const under = (base: string | undefined, ...parts: string[]) => (base ? [join(base, ...parts)] : [])
  return [
    // the native installers of Claude Code
    ...under(env.USERPROFILE, '.local', 'bin'),
    // npm install -g
    ...under(env.APPDATA, 'npm'),
    // TARGET_DIR of https://antigravity.google/cli/install.ps1
    ...under(env.LOCALAPPDATA, 'agy', 'bin')
  ]
}

/** Appends the folders that appeared to the process's PATH; true when there were any. What was there keeps its order. */
export async function refreshProcessPath({ platform = process.platform, env = process.env, login = freshLogin, exists = existsSync }: PathRefresh = {}): Promise<boolean> {
  const win = platform === 'win32'
  const sep = win ? ';' : ':'
  const current = (env.PATH ?? env.Path ?? '').split(sep).filter(Boolean)
  const found = win ? windowsDirs(env).filter(exists) : (await login()).split(sep).filter(Boolean)
  const key = (d: string) => (win ? d.toLowerCase().replace(/\\+$/, '') : d)
  const seen = new Set(current.map(key))
  const added = found.filter((d) => !seen.has(key(d)) && !!seen.add(key(d)))
  if (!added.length) return false
  env[env.PATH === undefined && env.Path !== undefined ? 'Path' : 'PATH'] = [...current, ...added].join(sep)
  return true
}

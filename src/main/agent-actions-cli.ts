import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { resolveCli, type ResolvedCli } from './adapters/proc.ts'

/**
 * The program of a panel action. npm's .cmd on Windows builds its script path from batch
 * variables, which resolveCli cannot follow: run npm-cli.js with node instead.
 */
export function resolveActionCli(name: string, o: { path?: string; platform?: NodeJS.Platform } = {}): ResolvedCli | null {
  const win = (o.platform ?? process.platform) === 'win32'
  if (!win || name !== 'npm') return resolveCli(name, o)
  for (const d of (o.path ?? process.env.PATH ?? process.env.Path ?? '').split(';').filter(Boolean)) {
    const js = join(d, 'node_modules', 'npm', 'bin', 'npm-cli.js')
    if (!existsSync(join(d, 'npm.cmd')) || !existsSync(js)) continue
    const node = join(d, 'node.exe')
    return { cmd: existsSync(node) ? node : 'node', prefix: [js] }
  }
  return resolveCli(name, o)
}

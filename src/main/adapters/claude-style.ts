import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { diagLogOnChange } from '../diag-log.ts'
import type { RunOpts } from './types.ts'

/** A style shipped by a plugin is only found as "plugin:style"; any other name silently means Default. */
export const CONCISE_STYLE = 'brandyterm-style:conciso'

let conciseOn = (): boolean => false

/** The user's "concise replies" setting, read on each run. */
export function setConciseOutput(get: () => boolean): void {
  conciseOn = get
}

/** where the plugin that ships the style may be: the packaged app's resources, or the source tree's */
function styleRoots(): string[] {
  const res = (process as { resourcesPath?: string }).resourcesPath
  return [...(res ? [join(res, 'output-style')] : []), join(process.cwd(), 'resources', 'output-style')]
}

/**
 * The output style of a run and the plugin dir that ships it, or null. Only thread runs get it (work,
 * planning and the report on the same session, so their prompt cache still matches): the coordinator
 * and the other helper runs answer in fixed formats. Nothing is written to ~/.claude or the project.
 */
export function conciseStyle(opts: Pick<RunOpts, 'thread'>, roots = styleRoots()): { plugin: string; style: string } | null {
  if (!conciseOn() || !opts.thread) return null
  const plugin = roots.find((dir) => existsSync(join(dir, 'output-styles', 'conciso.md')))
  if (!plugin) {
    diagLogOnChange('style:missing', 'plugins', 'warn', 'estilo conciso não encontrado', { searched: roots })
    return null
  }
  return { plugin, style: CONCISE_STYLE }
}

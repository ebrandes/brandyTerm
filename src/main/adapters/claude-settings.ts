import { rtkSettings } from '../rtk.ts'
import { codeModeSettings } from './claude-env.ts'
import type { RunOpts } from './types.ts'

const SCAN_SANDBOX = { sandbox: { enabled: true, autoAllowBashIfSandboxed: true } }

/** The one `--settings` of a run (CLI flag and SDK option): Code Mode, the scan's sandbox and the
 *  RTK hook travel together. `env` is the environment the run starts with. */
export function runSettings(tools: RunOpts['tools'], rtk: string | null, env: NodeJS.ProcessEnv, outputStyle?: string): string {
  const style = outputStyle ? { outputStyle } : {}
  const base = { ...codeModeSettings(env), ...(tools === 'scan' ? SCAN_SANDBOX : {}), ...style }
  return rtk ? rtkSettings(rtk, base) : JSON.stringify(base)
}

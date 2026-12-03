import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveCli, type ResolvedCli } from './proc.ts'

export interface AgyProbe {
  found: boolean
  version?: string
  loggedIn: boolean
  note: string
  /** the model ids `agy models` lists; absent when it did not */
  models?: string[]
}

export type AgyExec = (cmd: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeout: number }) => Promise<string>

const TIMEOUT = 15000

const run: AgyExec = (cmd, args, o) =>
  new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { ...o, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(out)))
    // agy waits for an open stdin in headless mode
    child.stdin?.end()
  })

/** With GEMINI_API_KEY set, `/usage` exits with an error: agy must use the account login. */
export function agyEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...base }
  delete env.GEMINI_API_KEY
  // the user's global agy hooks only act inside a terminal pane that sets these
  for (const k of Object.keys(env)) if (k.startsWith('ORCA_')) delete env[k]
  return env
}

export const parseAgyModels = (out: string): string[] => [...out.matchAll(/^(gemini-\S+)/gm)].map((m) => m[1])

/** Is `agy` there, which version, is it logged in and what does it run? Spends no tokens (`/usage` runs no model turn). */
export async function probeAgy(exec: AgyExec = run, cli: ResolvedCli | null = resolveCli('agy')): Promise<AgyProbe> {
  if (!cli) return { found: false, loggedIn: false, note: 'não instalado' }
  const cwd = mkdtempSync(join(tmpdir(), 'brandy-agy-probe-'))
  const call = (args: string[]) => exec(cli.cmd, [...cli.prefix, ...args], { cwd, env: agyEnv(), timeout: TIMEOUT })
  try {
    const version = await call(['--version']).then((out) => out.trim().split('\n')[0] || undefined, () => undefined)
    const loggedIn = await call(['-p', '/usage', '--output-format', 'json']).then(
      // num_turns 0 proves it was answered as a command, not sent to the model as a prompt
      (out) => {
        const r = JSON.parse(out)
        return r.status === 'SUCCESS' && r.num_turns === 0
      }
    ).catch(() => false)
    const models = loggedIn ? await call(['models']).then(parseAgyModels, () => undefined) : undefined
    return { found: true, version, loggedIn, note: loggedIn ? 'login ativo' : 'sem login: rode agy no terminal', ...(models?.length ? { models } : {}) }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

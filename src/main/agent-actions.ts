import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { agentCommand, type ActionStatus, type AgentActionKind } from '../shared/agent-actions.ts'
import { killPidTree, type ResolvedCli } from './adapters/proc.ts'
import { resolveActionCli } from './agent-actions-cli.ts'
import { loginPath } from './connectors/shell-path.ts'

/**
 * Runs the install and update commands of the AGENTES panel: only entries of the fixed table,
 * only when the user confirms, one at a time.
 */

export interface ExecOpts {
  /** PATH of the child; the app's when absent */
  path?: string
  /** variables added to the app's environment */
  env?: Record<string, string>
  /** how long a cancelled command may take to leave before it is killed */
  graceMs?: number
}

export type Exec = (cli: ResolvedCli, args: string[], onLine: (line: string) => void, opts?: ExecOpts) => {
  /** exit code; null when it was killed */
  done: Promise<number | null>
  cancel: () => void
}

/** its own process group: a vendor script starts others, and cancel has to reach them */
export const spawnAction: Exec = (cli, args, onLine, { path, env: extra, graceMs = 3000 } = {}) => {
  const win = process.platform === 'win32'
  const env = path || extra ? { ...process.env, ...extra, ...(path ? { PATH: path } : {}) } : process.env
  const child = spawn(cli.cmd, [...cli.prefix, ...args], { cwd: homedir(), env, detached: !win, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [child.stdout, child.stderr]) {
    let rest = ''
    stream.setEncoding('utf8')
    stream.on('data', (d: string) => {
      // progress bars redraw with \r
      const parts = (rest + d).split(/[\r\n]+/)
      rest = parts.pop()!.slice(-2000)
      for (const p of parts) if (p.trim()) onLine(p.trim())
    })
    stream.on('end', () => {
      if (rest.trim()) onLine(rest.trim())
    })
  }
  let finish: (code: number | null) => void = () => {}
  const done = new Promise<number | null>((resolve) => {
    finish = resolve
    child.on('error', (e) => {
      onLine(String(e))
      resolve(-1)
    })
    child.on('close', (code) => resolve(code))
  })
  const signal = (name: NodeJS.Signals) => {
    if (child.pid === undefined) return
    try {
      if (win) killPidTree(child.pid, 'win32')
      else process.kill(-child.pid, name)
    } catch {
      // already gone
    }
  }
  const cancel = () => {
    signal('SIGTERM')
    // whatever ignores it, or keeps the pipes open from outside the group, must not hold the panel
    const force = setTimeout(() => {
      signal('SIGKILL')
      child.stdout.destroy()
      child.stderr.destroy()
      finish(null)
    }, graceMs)
    void done.then(() => clearTimeout(force))
  }
  return { done, cancel }
}

const MAX_LINES = 40
const clean = (line: string) => line.replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '').slice(0, 400)

interface Deps {
  onStatus: (s: ActionStatus) => void
  /** detects the agents again, before the result is reported */
  after: () => Promise<void>
  exec?: Exec
  resolve?: (name: string, path?: string) => ResolvedCli | null
  /** the login shell's PATH: an app opened from the Finder has a bare one */
  path?: () => Promise<string>
  platform?: NodeJS.Platform
  timeoutMs?: number
}

export function createActionRunner({ onStatus, after, exec = spawnAction, resolve = (name, path) => resolveActionCli(name, { path }), path = loginPath, platform = process.platform, timeoutMs = 600_000 }: Deps) {
  let busy = false
  let stop: ((why: string) => void) | null = null

  return {
    async run(agent: string, kind: AgentActionKind): Promise<{ ok: boolean; error?: string }> {
      const command = typeof agent === 'string' && typeof kind === 'string' ? agentCommand(agent, kind, platform) : null
      if (!command?.runnable) return { ok: false, error: 'Ação desconhecida' }
      if (busy) return { ok: false, error: 'Já há uma ação em andamento' }
      busy = true
      let PATH: string
      let cli: ResolvedCli | null
      try {
        PATH = await path()
        cli = resolve(command.program, PATH)
      } catch (e) {
        busy = false
        return { ok: false, error: String(e) }
      }
      if (!cli) {
        busy = false
        const node = command.program === 'npm' ? ': instale o Node.js nesse computador e tente de novo' : ''
        return { ok: false, error: `${command.program} não encontrado no PATH${node}` }
      }

      let lines: string[] = []
      let ended = false
      let why = ''
      const report = (state: ActionStatus['state'], error?: string) => onStatus({ agent, kind, state, lines, ...(error ? { error } : {}) })
      report('running')
      const child = exec(cli, command.args, (line) => {
        if (ended) return
        lines = [...lines, clean(line)].slice(-MAX_LINES)
        report('running')
      }, { path: PATH })
      stop = (reason) => {
        why ||= reason
        child.cancel()
      }
      const timer = setTimeout(() => stop?.('demorou demais e foi interrompido'), timeoutMs)
      timer.unref()

      void child.done.then(async (code) => {
        ended = true
        stop = null
        clearTimeout(timer)
        // a failed or cancelled run may still have changed what is installed
        await after().catch(() => {})
        busy = false
        const error = why || (code === 0 ? '' : `o comando terminou com código ${code ?? 'desconhecido'}`)
        report(error ? 'error' : 'done', error || undefined)
      })
      return { ok: true }
    },

    cancel() {
      stop?.('cancelado')
    }
  }
}

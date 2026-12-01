import { clipboard, type WebContents } from 'electron'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { spawn, type IPty } from '@lydell/node-pty'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import { perCaller, RemoteTerminals } from './terminal-remote.ts'
import type { TerminalAccess } from './remote/terminal-access.ts'

/**
 * Integrated terminal: one shell per project, started in the project folder on
 * first open and kept alive while the app runs (closing the panel only hides it).
 */

const ptys = new Map<string, IPty>()
/** ptys whose width the renderer must not change (their output is parsed) */
const fixed = new Set<string>()
/** where each pty's output goes; a reopened window takes it over */
const senders = new Map<string, WebContents>()

/** pty id (the project id, for project terminals) → pid of its shell */
export const terminalPids = (): Map<string, number> => new Map([...ptys].map(([id, pty]) => [id, pty.pid]))

function shell(): { file: string; args: string[] } {
  if (process.platform === 'win32') return { file: process.env.COMSPEC || 'powershell.exe', args: [] }
  // login shell: GUI apps on macOS start without the user's PATH
  return { file: process.env.SHELL || '/bin/zsh', args: ['-l'] }
}

interface PtyOpts {
  file: string
  args: string[]
  cwd: string
  cols: number
  rows: number
  env?: Record<string, string | undefined>
  /** keep this width: resizes from the renderer are ignored */
  fixedCols?: boolean
  onData?: (data: string) => void
  onExit?: (exitCode: number) => void
}

/** drops unset variables (an `undefined` value would reach the child as the text "undefined") */
function cleanEnv(env: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((kv): kv is [string, string] => kv[1] !== undefined))
}

/** Runs a program in a pty whose screen is the renderer's xterm with the same id. */
export function spawnPty(sender: WebContents, id: string, o: PtyOpts): void {
  // a window opened again takes over the output of the pty that kept running
  if (ptys.has(id)) return void senders.set(id, sender)
  senders.set(id, sender)
  const pty = spawn(o.file, o.args, {
    name: 'xterm-256color',
    cols: Math.max(o.cols, 20),
    rows: Math.max(o.rows, 5),
    cwd: existsSync(o.cwd) ? o.cwd : homedir(),
    env: cleanEnv({ ...process.env, TERM_PROGRAM: 'BrandyTerm', ...o.env })
  })
  ptys.set(id, pty)
  if (o.fixedCols) fixed.add(id)
  const to = () => {
    const s = senders.get(id)
    return s && !s.isDestroyed() ? s : undefined
  }
  pty.onData((data) => {
    o.onData?.(data)
    if (ptys.get(id) === pty) to()?.send('term:data', { id, data })
  })
  pty.onExit(({ exitCode }) => {
    o.onExit?.(exitCode)
    // killed and replaced under the same id: the new one keeps its slot and its window
    if (ptys.has(id) && ptys.get(id) !== pty) return
    ptys.delete(id)
    fixed.delete(id)
    to()?.send('term:exit', { id, exitCode })
    senders.delete(id)
  })
}

/** the terminal copies and pastes through the system clipboard (no renderer clipboard permission needed) */
function registerClipboardIpc(): void {
  registry.add('clipboard:read', () => clipboard.readText(), ruleOf('clipboard:read'))
  registry.add('clipboard:write', (text: string) => clipboard.writeText(String(text)), ruleOf('clipboard:write'))
}

/** the shells of paired devices, apart from the ones on screen here */
let remoteShells: RemoteTerminals | undefined

function startRemoteShells(access: TerminalAccess): RemoteTerminals {
  const shells = new RemoteTerminals({
    spawn: (cwd, cols, rows) => {
      const { file, args } = shell()
      return spawn(file, args, {
        name: 'xterm-256color', cols, rows,
        cwd: existsSync(cwd) ? cwd : homedir(),
        env: cleanEnv({ ...process.env, TERM_PROGRAM: 'BrandyTerm' })
      })
    },
    push: access.push,
    allowed: access.allowed
  })
  access.onChange(() => shells.prune())
  return shells
}

type Size = { id: string; cols: number; rows: number }

export function registerTerminalIpc(cwdOf: (projectId: string) => string | null | undefined, access?: TerminalAccess): void {
  registerClipboardIpc()
  const shells = (remoteShells = access && startRemoteShells(access))
  const sized = (a: Size) => ({ id: String(a.id), cols: Number(a.cols) || 80, rows: Number(a.rows) || 24 })
  registry.add('term:open', perCaller((a: Size, ctx) => {
    const { id, cols, rows } = sized(a)
    const cwd = cwdOf(id)
    if (!cwd) return false
    spawnPty(ctx.sender as WebContents, id, { ...shell(), cwd, cols, rows })
    return true
  }, (a: Size, device) => {
    const { id, cols, rows } = sized(a)
    const cwd = cwdOf(id)
    if (!cwd || !shells || !access?.allowed(device, id)) return false
    shells.open(device, id, cwd, cols, rows)
    return true
  }), ruleOf('term:open'))
  registry.add('term:write', perCaller(
    (a: { id: string; data: string }) => void ptys.get(String(a.id))?.write(String(a.data)),
    (a, device) => shells?.write(device, String(a.id), String(a.data))
  ), ruleOf('term:write'))
  registry.add('term:resize', perCaller((a: Size) => {
    const cols = Math.max(Number(a.cols) || 0, 20)
    const rows = Math.max(Number(a.rows) || 0, 5)
    try {
      const pty = ptys.get(String(a.id))
      if (pty) pty.resize(fixed.has(String(a.id)) ? pty.cols : cols, rows)
    } catch {
      // the shell may have just exited
    }
  }, (a, device) => shells?.resize(device, String(a.id), Number(a.cols), Number(a.rows))), ruleOf('term:resize'))
  registry.add('term:kill', perCaller(
    (id: string) => killTerminal(String(id)),
    (id, device) => shells?.kill(device, String(id))
  ), ruleOf('term:kill'))
}

/** types into a pty from the main process; false when it is not running */
export function writeTerminal(id: string, data: string): boolean {
  const pty = ptys.get(id)
  pty?.write(data)
  return !!pty
}

export function killTerminal(id: string): void {
  ptys.get(id)?.kill()
  ptys.delete(id)
}

export function killAllTerminals(): void {
  remoteShells?.killAll()
  for (const id of [...ptys.keys()]) killTerminal(id)
}

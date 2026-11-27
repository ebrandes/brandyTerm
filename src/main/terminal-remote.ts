// Shells opened by a paired device. Each device has its own, apart from the computer's: it can't take
// over the output or the size of what is on screen here, and no other device can address it.
import type { CallCtx } from './rpc/registry.ts'

const BACKLOG = 64 * 1024

export interface RemotePty {
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(): void
  onData(cb: (data: string) => void): unknown
  onExit(cb: (e: { exitCode: number }) => void): unknown
}

export interface RemoteTermDeps {
  spawn(cwd: string, cols: number, rows: number): RemotePty
  push(deviceId: string, topic: string, payload: unknown): unknown
  /** the device may still use a terminal and the project is still one it can see */
  allowed(deviceId: string, projectId: string): boolean
  /** how long output is gathered before it is sent */
  delayMs?: number
}

interface Shell {
  device: string
  id: string
  pty: RemotePty
  backlog: string
  pending: string
  timer?: ReturnType<typeof setTimeout>
}

const size = (n: number, min: number): number => Math.max(min, Math.floor(n) || min)

export class RemoteTerminals {
  private shells = new Map<string, Shell>()
  private deps: RemoteTermDeps

  constructor(deps: RemoteTermDeps) {
    this.deps = deps
  }

  private key = (device: string, id: string): string => JSON.stringify([device, id])

  open(device: string, id: string, cwd: string, cols: number, rows: number): void {
    const key = this.key(device, id)
    const have = this.shells.get(key)
    if (have) {
      // the device came back: it gets the whole backlog, so nothing pending is sent twice
      have.pty.resize(size(cols, 20), size(rows, 5))
      have.pending = have.backlog
      this.schedule(have)
      return
    }
    const shell: Shell = { device, id, pty: this.deps.spawn(cwd, size(cols, 20), size(rows, 5)), backlog: '', pending: '' }
    this.shells.set(key, shell)
    shell.pty.onData((data) => {
      if (this.shells.get(key) !== shell) return
      shell.backlog = (shell.backlog + data).slice(-BACKLOG)
      shell.pending = (shell.pending + data).slice(-BACKLOG)
      this.schedule(shell)
    })
    shell.pty.onExit(({ exitCode }) => {
      if (this.shells.get(key) !== shell) return
      this.flush(shell)
      if (this.shells.delete(key)) this.deps.push(device, 'term:exit', { id, exitCode })
    })
  }

  private schedule(shell: Shell): void {
    shell.timer ??= setTimeout(() => this.flush(shell), this.deps.delayMs ?? 8)
  }

  private flush(shell: Shell): void {
    clearTimeout(shell.timer)
    shell.timer = undefined
    const data = shell.pending
    shell.pending = ''
    if (!this.deps.allowed(shell.device, shell.id)) this.kill(shell.device, shell.id)
    else if (data) this.deps.push(shell.device, 'term:data', { id: shell.id, data })
  }

  write(device: string, id: string, data: string): void {
    this.shells.get(this.key(device, id))?.pty.write(data)
  }

  resize(device: string, id: string, cols: number, rows: number): void {
    try {
      this.shells.get(this.key(device, id))?.pty.resize(size(cols, 20), size(rows, 5))
    } catch {
      /* it just ended */
    }
  }

  kill(device: string, id: string): void {
    const key = this.key(device, id)
    const shell = this.shells.get(key)
    if (!shell) return
    this.shells.delete(key)
    clearTimeout(shell.timer)
    try {
      shell.pty.kill()
    } catch {
      /* it already ended */
    }
  }

  /** after a revocation, a permission change or a project being hidden */
  prune(): void {
    for (const s of [...this.shells.values()]) if (!this.deps.allowed(s.device, s.id)) this.kill(s.device, s.id)
  }

  killAll(): void {
    for (const s of [...this.shells.values()]) this.kill(s.device, s.id)
  }
}

/** one handler for the window, another for a paired device: a remote call never reaches the first */
export function perCaller<A, W, R>(
  window: (arg: A, ctx: CallCtx) => W,
  remote: (arg: A, deviceId: string) => R
): (arg: A, ctx: CallCtx) => W | R {
  return (arg, ctx) => (ctx.remote ? remote(arg, ctx.remote.deviceId) : window(arg, ctx))
}

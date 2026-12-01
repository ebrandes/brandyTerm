import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'
import type { AccountsState, ClaudeAccount, LimitWindow } from '../shared/types.ts'
import { liveWindow } from '../shared/account-usage.ts'
import { fetchUsage } from './account-usage.ts'
import type { ClaudeAuth, RateInfo } from './adapters/auth.ts'
import { claudeEnv } from './adapters/claude-env.ts'
import { runSettings } from './adapters/claude-settings.ts'
import { resolveCli, spawnCli } from './adapters/proc.ts'
import { execFile } from 'node:child_process'

/**
 * Claude accounts BrandyTerm can bill. The CLI's own login is always there; extra
 * accounts are `claude setup-token` tokens, kept encrypted with the OS keychain
 * (safeStorage) and passed only to the child process as CLAUDE_CODE_OAUTH_TOKEN.
 * Sessions stay in ~/.claude, so chats and context survive a switch.
 */

/** switch before the hard stop: a run started at 99% would fail halfway */
const NEAR_LIMIT = 0.98
/** how often the free usage reading repeats; at startup, older readings may also cost a Haiku run */
const REFRESH_MS = 5 * 60 * 1000
const STALE_MS = 30 * 60 * 1000

interface Saved {
  activeId: string
  autoSwitch: boolean
  list: (ClaudeAccount & { token?: string })[]
}

const now = () => Math.floor(Date.now() / 1000)
const used = (w?: LimitWindow) => liveWindow(w, now())?.utilization ?? 0

export class Accounts extends EventEmitter {
  state: AccountsState = { list: [{ id: 'login', label: 'Principal', kind: 'login' }], activeId: 'login', autoSwitch: true }
  private tokens = new Map<string, string>()
  private reading = new Map<string, Promise<boolean>>()
  private file = join(app.getPath('userData'), 'accounts.json')

  init(): void {
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Saved
      this.state.list = saved.list.map(({ token, ...a }) => {
        if (token) this.tokens.set(a.id, token)
        return { ...a, checking: false }
      })
      if (!this.state.list.some((a) => a.kind === 'login')) this.state.list.unshift({ id: 'login', label: 'Principal', kind: 'login' })
      this.state.activeId = this.state.list.some((a) => a.id === saved.activeId) ? saved.activeId : 'login'
      this.state.autoSwitch = saved.autoSwitch !== false
    } catch {
      // first run: only the CLI login
    }
    void this.detectPlan()
  }

  private save(): void {
    const list = this.state.list.map(({ checking: _c, ...a }) => ({ ...a, token: this.tokens.get(a.id) }))
    writeFileSync(this.file, JSON.stringify({ activeId: this.state.activeId, autoSwitch: this.state.autoSwitch, list } satisfies Saved, null, 2))
  }

  private changed(persist = true): void {
    if (persist) this.save()
    this.emit('change')
  }

  private get(id: string): ClaudeAccount | undefined {
    return this.state.list.find((a) => a.id === id)
  }

  private env(a: ClaudeAccount): Record<string, string | undefined> {
    const enc = this.tokens.get(a.id)
    if (a.kind !== 'token' || !enc) return {}
    try {
      return { CLAUDE_CODE_OAUTH_TOKEN: safeStorage.decryptString(Buffer.from(enc, 'base64')) }
    } catch {
      // keychain key changed (app renamed, other machine): the token is unreadable, ask for it again
      a.error = 'Não consegui ler o token salvo; remova e adicione a conta de novo'
      return {}
    }
  }

  private limited(a: ClaudeAccount): boolean {
    return (a.limitedUntil ?? 0) > now()
  }

  /** usable account with the most weekly room, other than `except` */
  private best(except: string): ClaudeAccount | undefined {
    return this.state.list
      .filter((a) => a.id !== except && !this.limited(a) && !a.error && used(a.sevenDay) < NEAR_LIMIT)
      .sort((x, y) => used(x.sevenDay) - used(y.sevenDay))[0]
  }

  private switchTo(a: ClaudeAccount, auto: boolean): void {
    const from = this.get(this.state.activeId)
    this.state.activeId = a.id
    if (auto) this.state.lastSwitch = `Trocou de ${from?.label ?? '?'} para ${a.label} (limite) às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    this.changed()
  }

  auth(): ClaudeAuth {
    return {
      pick: () => {
        let a = this.get(this.state.activeId) ?? this.state.list[0]
        const other = this.state.autoSwitch && this.limited(a) ? this.best(a.id) : undefined
        if (other) {
          this.switchTo(other, true)
          a = other
        }
        let env = this.env(a)
        // an unreadable token would leave the run on the CLI login under this account's id
        if (a.kind === 'token' && !env.CLAUDE_CODE_OAUTH_TOKEN) {
          const fallback = this.best(a.id) ?? this.get('login') ?? this.state.list[0]
          this.switchTo(fallback, true)
          a = fallback
          env = this.env(a)
        }
        return { id: a.id, label: a.label, env }
      },
      report: (id, info) => this.report(id, info),
      failover: (id) => {
        const a = this.get(id)
        if (a && !this.limited(a)) a.limitedUntil = now() + 3600
        const next = this.state.autoSwitch ? this.best(id) : undefined
        if (next) this.switchTo(next, true)
        else this.changed()
        return next ? { label: next.label } : null
      }
    }
  }

  report(id: string, info: RateInfo): void {
    const a = this.get(id)
    if (!a) return
    const w = info.unifiedWindows ?? {}
    if (w.five_hour) a.fiveHour = { utilization: w.five_hour.utilization, resetsAt: w.five_hour.resetsAt }
    if (w.seven_day) a.sevenDay = { utilization: w.seven_day.utilization, resetsAt: w.seven_day.resetsAt }
    if (info.status === 'rejected') a.limitedUntil = info.resetsAt ?? now() + 3600
    else if (this.limited(a) && info.status?.startsWith('allowed')) a.limitedUntil = undefined
    this.settle(a)
  }

  /** after a new reading: leave the active account if it is out of room, then publish */
  private settle(a: ClaudeAccount): void {
    a.checkedAt = new Date().toISOString()
    a.error = undefined
    const near = this.limited(a) || used(a.fiveHour) >= NEAR_LIMIT || used(a.sevenDay) >= NEAR_LIMIT
    const next = near && this.state.autoSwitch && a.id === this.state.activeId ? this.best(a.id) : undefined
    if (next) this.switchTo(next, true)
    else this.changed()
  }

  // ---- user actions -------------------------------------------------

  activate(id: string): void {
    const a = this.get(id)
    if (a) this.switchTo(a, false)
  }

  setAutoSwitch(on: boolean): void {
    this.state.autoSwitch = on
    this.changed()
  }

  rename(id: string, label: string): void {
    const a = this.get(id)
    if (!a || !label.trim()) return
    a.label = label.trim().slice(0, 40)
    this.changed()
  }

  remove(id: string): void {
    const a = this.get(id)
    if (!a || a.kind === 'login') return
    this.state.list = this.state.list.filter((x) => x.id !== id)
    this.tokens.delete(id)
    if (this.state.activeId === id) this.state.activeId = 'login'
    this.changed()
  }

  addToken(label: string, token: string): ClaudeAccount {
    const t = token.trim()
    if (!/^sk-ant-[\w-]{20,}$/.test(t)) throw new Error('Token inválido: deve começar com sk-ant-')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('O sistema não oferece armazenamento seguro para o token')
    const a: ClaudeAccount = { id: randomUUID(), label: label.trim().slice(0, 40) || 'Outra conta', kind: 'token' }
    this.tokens.set(a.id, safeStorage.encryptString(t).toString('base64'))
    this.state.list.push(a)
    this.changed()
    void this.probe(a.id)
    return a
  }

  private probeDir(): string {
    const dir = join(app.getPath('userData'), 'probe')
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    return dir
  }

  /** env to read this account with; null when its token is unreadable (it would read the CLI login instead) */
  private readEnv(a: ClaudeAccount): NodeJS.ProcessEnv | null {
    const env = this.env(a)
    return a.kind === 'token' && !env.CLAUDE_CODE_OAUTH_TOKEN ? null : claudeEnv(env)
  }

  /** Free reading of the real plan usage (no model call). False when it gives nothing for this account. */
  refresh(id: string): Promise<boolean> {
    const running = this.reading.get(id)
    if (running) return running
    const read = this.readUsage(id).finally(() => this.reading.delete(id))
    this.reading.set(id, read)
    return read
  }

  private async readUsage(id: string): Promise<boolean> {
    const a = this.get(id)
    const cli = resolveCli('claude')
    const env = a && this.readEnv(a)
    if (!a || !cli || !env) return false
    const usage = await fetchUsage(cli, this.probeDir(), env)
    // removed while we were reading
    if (!usage || this.get(id) !== a) return false
    a.fiveHour = usage.fiveHour ?? a.fiveHour
    a.sevenDay = usage.sevenDay ?? a.sevenDay
    a.limitedUntil = usage.limitedUntil
    this.settle(a)
    return true
  }

  /** Reads the limits now: for free when possible, otherwise with a one-word Haiku run (a few cached tokens). */
  async probe(id: string): Promise<void> {
    const a = this.get(id)
    if (!a || a.checking) return
    a.checking = true
    this.changed(false)
    try {
      if (!(await this.refresh(id))) await this.haikuProbe(a)
    } finally {
      a.checking = false
      this.changed()
    }
  }

  private async haikuProbe(a: ClaudeAccount): Promise<void> {
    const cli = resolveCli('claude')
    const env = this.readEnv(a)
    if (!cli || !env) return
    let err: string | undefined
    let seen = false
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--tools', '', '--strict-mcp-config', '--model', 'haiku', '--settings', runSettings('none', null, env)]
    await spawnCli(cli, args, {
      cwd: this.probeDir(),
      env,
      input: 'Responda apenas: ok',
      onLine: (line) => {
        try {
          const ev = JSON.parse(line)
          if (ev.type === 'rate_limit_event' && ev.rate_limit_info) {
            seen = true
            this.report(a.id, ev.rate_limit_info)
          } else if (ev.type === 'result' && ev.is_error) err = String(ev.result ?? 'erro')
        } catch {
          // not JSON
        }
      }
    }).done
    if (err && !seen) a.error = /401|invalid|authenticate/i.test(err) ? 'Token inválido ou expirado' : err.slice(0, 120)
  }

  /** At startup and then every few minutes, so the sidebar also follows use made outside the app. */
  async keepFresh(): Promise<void> {
    for (const a of [...this.state.list]) {
      const age = a.checkedAt ? Date.now() - Date.parse(a.checkedAt) : Infinity
      if (age > STALE_MS) await this.probe(a.id)
      else await this.refresh(a.id)
    }
    // only the free reading repeats: a Haiku run would spend tokens and could start a 5h window
    setInterval(() => {
      for (const a of this.state.list) void this.refresh(a.id)
    }, REFRESH_MS).unref()
  }

  /** plan of the CLI login, from `claude auth status` (shown next to the account) */
  private detectPlan(): Promise<void> {
    const cli = resolveCli('claude')
    if (!cli) return Promise.resolve()
    const env = claudeEnv({})
    return new Promise((resolve) => {
      execFile(cli.cmd, [...cli.prefix, 'auth', 'status', '--json'], { env, timeout: 15000, windowsHide: true }, (e, out) => {
        try {
          const s = JSON.parse(out)
          const login = this.get('login')
          if (login && s.loggedIn) login.plan = String(s.planTier ?? s.subscriptionType ?? '').replace(/_/g, ' ') || undefined
          this.changed(false)
        } catch {
          // not logged in or old CLI
        }
        resolve()
      })
    })
  }
}

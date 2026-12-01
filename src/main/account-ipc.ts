import type { WebContents } from 'electron'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import { homedir } from 'node:os'
import type { Accounts } from './accounts.ts'
import type { AccountsState } from '../shared/account-types.ts'
import { loginCodeInput, LoginAttempts } from './account-login-scan.ts'
import { LoginReader } from './account-login-session.ts'
import { codeModeEnv } from './adapters/claude-env.ts'
import { resolveCli } from './adapters/proc.ts'
import { killTerminal, spawnPty, writeTerminal } from './terminal.ts'

/** id of the pty (and renderer xterm) that runs `claude setup-token` */
export const LOGIN_TERM = 'account-login'
/**
 * Account IPC. Adding an account runs `claude setup-token` in a pty shown in the
 * renderer: the browser asks for the claude.ai login, the CLI prints a long-lived
 * token, and the token is captured from the output and stored encrypted.
 */
export function registerAccountIpc(accounts: Accounts): void {
  const attempts = new LoginAttempts()
  registry.add('accounts:activate', (id: string) => accounts.activate(String(id)), ruleOf('accounts:activate'))
  registry.add('accounts:auto', (on: boolean) => accounts.setAutoSwitch(!!on), ruleOf('accounts:auto'))
  registry.add('accounts:rename', (a: { id: string; label: string }) => accounts.rename(String(a.id), String(a.label ?? '')), ruleOf('accounts:rename'))
  registry.add('accounts:remove', (id: string) => accounts.remove(String(id)), ruleOf('accounts:remove'))
  registry.add('accounts:probe', (id: string) => accounts.probe(String(id)), ruleOf('accounts:probe'))
  registry.add('accounts:add-token', (a: { label: string; token: string }) => {
    accounts.addToken(String(a.label ?? ''), String(a.token ?? ''))
  }, ruleOf('accounts:add-token'))

  registry.add('accounts:login-start', (a: { label: string; rows: number }, ctx) => {
    const cli = resolveCli('claude')
    if (!cli) throw new Error('Claude Code não encontrado no PATH')
    const label = String(a.label ?? '').trim() || 'Outra conta'
    const attempt = attempts.begin()
    killTerminal(LOGIN_TERM)
    accounts.state.login = { label }
    accounts.emit('change')
    const publish = (login: AccountsState['login']) => {
      accounts.state.login = login
      accounts.emit('change')
    }
    const failed = (error: string) => `O Claude respondeu: ${error}`
    // never log what it reads: the one-time link and, at the end, the token
    const reader = new LoginReader({
      token: (token) => {
        try {
          accounts.addToken(label, token)
          publish(undefined)
        } catch (err) {
          publish({ label, error: (err as Error).message })
        }
        setTimeout(() => attempts.isCurrent(attempt) && killTerminal(LOGIN_TERM), 800)
      },
      // the CLI stays open after a refused code, so its error is shown right away
      progress: (scan) => {
        const url = scan.url ?? accounts.state.login?.url
        const error = scan.error && failed(scan.error)
        if (url !== accounts.state.login?.url || error !== accounts.state.login?.error) publish({ label, url, error })
      },
      failed: (error) =>
        publish({
          label,
          url: accounts.state.login?.url,
          error: error ? failed(error) : 'O login terminou sem token. Tente de novo ou cole o token.'
        })
    })
    spawnPty(ctx.sender as WebContents, LOGIN_TERM, {
      file: cli.cmd,
      args: [...cli.prefix, 'setup-token'],
      cwd: homedir(),
      // wide enough that the CLI never wraps the token across lines
      cols: 1000,
      rows: Number(a.rows) || 24,
      fixedCols: true,
      // the new token must come from the browser login, not from an env token
      env: { ...codeModeEnv(), CLAUDE_CODE_OAUTH_TOKEN: undefined },
      // a replaced attempt talks and exits late: it must not touch the new one
      onData: (data) => {
        if (attempts.isCurrent(attempt)) reader.data(data)
      },
      onExit: () => {
        if (attempts.isCurrent(attempt)) reader.end()
      }
    })
  }, ruleOf('accounts:login-start'))

  registry.add('accounts:login-code', (code: string) => {
    if (!writeTerminal(LOGIN_TERM, loginCodeInput(String(code ?? '')))) {
      throw new Error('O login já terminou. Clique em "Tentar de novo".')
    }
  }, ruleOf('accounts:login-code'))

  registry.add('accounts:login-cancel', () => {
    attempts.begin()
    accounts.state.login = undefined
    killTerminal(LOGIN_TERM)
    accounts.emit('change')
  }, ruleOf('accounts:login-cancel'))
}

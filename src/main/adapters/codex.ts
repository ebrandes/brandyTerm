import { codexEconomy } from '../codex-economy.ts'
import { codexOutdated } from '../codex-version.ts'
import { execFile } from 'node:child_process'
import type { AgentAdapter, AgentEvent, RunHandle, RunOpts } from './types.ts'
import { resolveCli, spawnCli } from './proc.ts'
import { attachmentText } from '../attach-content.ts'
import { codexCleared } from './codex-approval.ts'
import { codexItem } from './codex-events.ts'
import { gatewayFor } from './gateway-launch.ts'
import { LOCAL_NET, OPEN_NET } from './codex-net.ts'
import { codexLockArgs } from './codex-lock.ts'

function versionOf(cmd: string, prefix: string[]): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(cmd, [...prefix, '--version'], { timeout: 15000, windowsHide: true }, (err, out) =>
      resolve(err ? undefined : out.trim().split('\n')[0])
    )
  })
}

export function codexArgs(opts: RunOpts, hookArgs: string[] = []): string[] {
  if (opts.locked && opts.tools !== 'none') throw new Error('locked run must not have tools')
  const args = ['exec']
  if (opts.sessionId) args.push('resume', opts.sessionId)
  // -i takes several values, so it goes before the other flags and never swallows the final "-"
  const atts = opts.attachments ?? []
  for (const a of atts) if (a.kind === 'image') args.push('-i', a.path)
  args.push('--json', '--skip-git-repo-check')
  // headless runs cannot ask for approval: a working thread gets codex's sandbox (writes only
  // inside the project; local network only, or the internet with the project's "permitir tudo"),
  // everything else stays read-only
  const mode = opts.tools === 'work' ? 'workspace-write' : 'read-only'
  if (opts.sessionId) args.push('-c', `sandbox_mode="${mode}"`)
  else args.push('-s', mode, '-C', opts.cwd)
  if (opts.tools === 'work') for (const v of opts.allowAll ? OPEN_NET : LOCAL_NET) args.push('-c', v)
  if (opts.model) args.push('-m', opts.model)
  if (opts.effort) args.push('-c', `model_reasoning_effort="${opts.effort}"`)
  if (opts.autocompact) args.push('-c', `model_auto_compact_token_limit=${opts.autocompact}`)
  // connectors: work threads load the BrandyTerm gateway (a stdio MCP server); approval is in the hub
  const gw = opts.tools === 'work' ? gatewayFor(opts.thread) : null
  if (gw) {
    const env = Object.entries(gw.env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')
    args.push('-c', `mcp_servers.brandy.command=${JSON.stringify(gw.command)}`)
    args.push('-c', `mcp_servers.brandy.args=${JSON.stringify(gw.args)}`)
    args.push('-c', `mcp_servers.brandy.env={ ${env} }`)
    args.push('-c', 'mcp_servers.brandy.tool_timeout_sec=960')
    for (const name of codexCleared(!!opts.allowAll)) args.push('-c', `mcp_servers.brandy.tools.${name}.approval_mode="approve"`)
  }
  args.push(...(opts.locked ? codexLockArgs(!!opts.web) : hookArgs), '-')
  return args
}

export const codexAdapter: AgentAdapter = {
  id: 'codex',
  models: [],

  async detect() {
    const cli = resolveCli('codex')
    if (!cli) return { id: 'codex', name: 'Codex', installed: false, note: 'não instalado' }
    const version = await versionOf(cli.cmd, cli.prefix)
    return { id: 'codex', name: 'Codex', installed: true, outdated: codexOutdated(version), version, note: 'codex exec --json, sandbox na pasta do projeto' }
  },

  run(opts: RunOpts, onEvent: (e: AgentEvent) => void): RunHandle {
    const cli = resolveCli('codex')
    if (!cli) {
      onEvent({ kind: 'done', ok: false, text: '', error: 'Codex CLI não encontrado' })
      return { done: Promise.resolve(), cancel() {} }
    }
    const economy = opts.locked ? { args: [], env: {} } : codexEconomy(opts)
    const args = codexArgs(opts, economy.args)
    const atts = opts.attachments ?? []

    let finished = false
    const finish = (e: Extract<AgentEvent, { kind: 'done' }>) => {
      if (finished) return
      finished = true
      onEvent(e)
    }
    let lastText = ''
    let lastError = ''

    const run = spawnCli(cli, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...economy.env },
      input: opts.prompt + attachmentText(atts),
      onLine: (line) => {
        let ev: any
        try {
          ev = JSON.parse(line)
        } catch {
          return
        }
        switch (ev.type) {
          case 'thread.started':
            if (ev.thread_id) onEvent({ kind: 'session', sessionId: ev.thread_id })
            break
          case 'item.started':
          case 'item.updated':
          case 'item.completed':
            lastText = codexItem(ev.type, ev.item ?? {}, onEvent) ?? lastText
            break
          case 'turn.completed': {
            const u = ev.usage ?? {}
            onEvent({
              kind: 'usage',
              input: u.input_tokens ?? 0,
              output: (u.output_tokens ?? 0) + (u.reasoning_output_tokens ?? 0),
              cached: u.cached_input_tokens ?? 0
            })
            finish({ kind: 'done', ok: true, text: lastText })
            break
          }
          case 'turn.failed':
            lastError = ev.error?.message ?? 'turno falhou'
            finish({ kind: 'done', ok: false, text: lastText, error: lastError })
            break
          case 'error':
            lastError = ev.message ?? lastError
            break
        }
      }
    })

    return {
      cancel: run.cancel,
      pid: run.pid,
      done: run.done.then(({ code, stderr, cancelled }) => {
        if (cancelled) finish({ kind: 'done', ok: false, text: lastText, error: 'cancelado' })
        else finish({ kind: 'done', ok: false, text: lastText, error: lastError || stderr.trim().slice(-600) || `codex saiu com código ${code}` })
      })
    }
  }
}

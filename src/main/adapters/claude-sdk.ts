import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import type { CanUseTool, Options, PermissionResult } from '@anthropic-ai/claude-agent-sdk'
import { SdkSession } from './claude-session.ts'
import { resolveCli } from './proc.ts'
import type { AgentEvent, RunHandle, RunOpts } from './types.ts'
import { LIMIT_RE, claudeAuth } from './auth.ts'
import { claudeStream, describeTool } from './claude-events.ts'
import { claudePush } from './claude-push.ts'
import { claudeBackground, foreignResult } from './claude-background.ts'
import { sdkMessage } from './claude-message.ts'
import { gatewayFor } from './gateway-launch.ts'
import { BROWSER_TOOL_NAMES } from '../connectors/browser-tools.ts'
import { claudeEnv } from './claude-env.ts'
import { runSettings } from './claude-settings.ts'
import { conciseStyle } from './claude-style.ts'
import { readOnlyBashRules, rtkBin } from '../rtk.ts'
import { resolveModel } from '../../shared/model-prefix.ts'

/**
 * Claude runs through the Agent SDK. Same session files and flags as the CLI path, plus:
 * - threads ('work') get `canUseTool`: anything not pre-allowed (a Bash command that changes
 *   things, an edit, a web fetch) waits for the user's answer in the thread instead of failing;
 * - `keepAlive` runs (the coordinator) reuse one live process per key across turns.
 */

const TOOLS = ['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Skill', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TodoWrite']
/** never asked: reading, planning and loading skills */
const FREE = ['Read', 'Grep', 'Glob', 'Skill', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TodoWrite']

/** the gateway's tools: approval happens in the hub, so they are never asked here */
const BRANDY_TOOLS = ['list_connectors', 'connector_tools', 'call_connector', 'app_status', 'queue_apply', 'open_thread', 'read_thread', 'message_thread', ...BROWSER_TOOL_NAMES]
  .map((n) => `mcp__brandy__${n}`)
/** a connector call may wait for the user (approval, login): longer than the 60 s default */
const MCP_TOOL_TIMEOUT_MS = '960000'

/** a kept-alive session closes after this long without a turn (the next one resumes it) */
const IDLE_MS = 10 * 60_000

interface Live {
  session: SdkSession
  account: string
  model?: string
  effort?: RunOpts['effort']
  timer?: ReturnType<typeof setTimeout>
}
const live = new Map<string, Live>()
/** what each CLI process already reported as spent */
const costs = new WeakMap<SdkSession, { usd: number }>()

/** Closes every kept-alive session (app quitting). */
export function closeSdkSessions(): void {
  for (const l of live.values()) {
    if (l.timer) clearTimeout(l.timer)
    l.session.close()
  }
  live.clear()
}

/** a kept-alive session is reused only while it is the same conversation on the same account, model and effort */
export function sameLive(l: { session: { alive: boolean; sessionId?: string }; account: string; model?: string; effort?: RunOpts['effort'] }, opts: Pick<RunOpts, 'sessionId' | 'model' | 'effort'>, account: string): boolean {
  return l.session.alive && l.account === account && l.model === opts.model && l.effort === opts.effort && !!opts.sessionId && l.session.sessionId === opts.sessionId
}

/** The user's own Claude Code when it is a native binary (it updates itself); else the SDK's bundled one. */
function executable(): string | undefined {
  const cli = resolveCli('claude')
  return cli && !cli.prefix.length ? cli.cmd : undefined
}

function detailOf(tool: string, input: Record<string, unknown>): string | undefined {
  const s = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))
  let d: string | undefined
  if (tool === 'Bash') d = s(input.command)
  else if (tool === 'Edit') d = `${s(input.file_path)}\n--- antes\n${s(input.old_string)}\n+++ depois\n${s(input.new_string)}`
  else if (tool === 'Write') d = `${s(input.file_path)}\n${s(input.content)}`
  else d = s(input)
  return d && d.length > 2000 ? d.slice(0, 2000) + '\n…' : d
}

/** CLI flags the SDK has no option for; the default system prompt stays as it is */
function extraArgs({ autocompact, appendSystem }: RunOpts): { extraArgs?: Record<string, string> } {
  const args: Record<string, string> = {
    ...(autocompact ? { autocompact: String(autocompact) } : {}),
    ...(appendSystem ? { 'append-system-prompt': appendSystem } : {})
  }
  return Object.keys(args).length ? { extraArgs: args } : {}
}

export function buildOptions(opts: RunOpts, env: Record<string, string | undefined>, canUseTool: CanUseTool): Options {
  const work = opts.tools === 'work'
  const gw = work ? gatewayFor(opts.thread) : null
  const rtk = work ? rtkBin() : null
  const atts = opts.attachments ?? []
  const style = conciseStyle(opts)
  const plugins = [...(opts.plugins ?? []), ...(style ? [style.plugin] : [])]
  return {
    cwd: opts.cwd,
    env: gw ? { ...env, MCP_TOOL_TIMEOUT: MCP_TOOL_TIMEOUT_MS } : env,
    pathToClaudeCodeExecutable: executable(),
    model: resolveModel(opts.model),
    effort: opts.effort,
    resume: opts.sessionId,
    // threads: signs of life while the model writes, and the Code Mode script (claude-script.ts)
    ...(work ? { includePartialMessages: true } : {}),
    // the user's global hooks/plugins stay out; plugins the user turned on come in as plugin dirs
    settingSources: ['project'],
    strictMcpConfig: true,
    tools: work ? TOOLS : [],
    allowedTools: work ? [...FREE, ...(gw ? BRANDY_TOOLS : []), ...readOnlyBashRules(!!rtk)] : [],
    // alwaysLoad: the three tools are in the turn-1 prompt, never deferred behind tool search
    ...(gw ? { mcpServers: { brandy: { type: 'stdio' as const, command: gw.command, args: gw.args, env: gw.env, alwaysLoad: true, timeout: Number(MCP_TOOL_TIMEOUT_MS) } } } : {}),
    permissionMode: 'default',
    ...(work ? { canUseTool } : {}),
    plugins: plugins.map((path) => ({ type: 'local' as const, path })),
    // threads may re-read an attachment by path
    additionalDirectories: [...new Set(atts.map((a) => dirname(a.path)))],
    ...(opts.schema ? { outputFormat: { type: 'json_schema' as const, schema: opts.schema as Record<string, unknown> } } : {}),
    settings: runSettings(opts.tools, rtk, env, style?.style),
    ...extraArgs(opts)
  }
}

export function runClaudeSdk(opts: RunOpts, onEvent: (e: AgentEvent) => void): RunHandle {
  const account = claudeAuth().pick()
  const env: Record<string, string | undefined> = claudeEnv(account.env)
  let finished = false
  const finish = (e: Extract<AgentEvent, { kind: 'done' }>) => {
    if (finished) return
    finished = true
    const limited = !e.ok && e.error !== 'cancelado' && (stream.rejected || LIMIT_RE.test(e.error ?? ''))
    onEvent({ ...e, limited, account: account.id })
  }

  // "always" is remembered by BrandyTerm on the thread (allow-rules.ts), not as SDK permission
  // updates: those may write to the project's .claude/settings.local.json
  const canUseTool: CanUseTool = async (tool, input, { signal, blockedPath }): Promise<PermissionResult> => {
    if (tool.startsWith('mcp__brandy__')) return { behavior: 'allow', updatedInput: input }
    if (!opts.approve) return { behavior: 'deny', message: 'Execução sem aprovação disponível: a ferramenta foi negada.' }
    const summary = describeTool(tool, input)
    const d = await opts.approve({ tool, input, summary, detail: detailOf(tool, input), blockedPath, signal })
    if (d === 'deny') return { behavior: 'deny', message: `O usuário negou ${summary}. Siga sem isso ou pergunte com PERGUNTA:.` }
    return { behavior: 'allow', updatedInput: input }
  }

  const key = opts.keepAlive
  let l = key ? live.get(key) : undefined
  if (l && !sameLive(l, opts, account.id)) {
    l.session.close()
    if (l.timer) clearTimeout(l.timer)
    live.delete(key!)
    l = undefined
  }
  if (l?.timer) clearTimeout(l.timer)
  const session = l?.session ?? new SdkSession(buildOptions(opts, env, canUseTool))
  if (key && !l) live.set(key, { session, account: account.id, model: opts.model, effort: opts.effort })
  const spent = costs.get(session) ?? { usd: 0 }
  costs.set(session, spent)
  const stream = claudeStream(onEvent, account.id, opts.sessionId ? opts.tasks : undefined, spent)

  const first = randomUUID()
  const pushes = claudePush(first)
  // the folders the session may read were set with the first message's files
  const folders = new Set((opts.attachments ?? []).map((a) => dirname(a.path)))
  const sentIds = new Set([first])
  let answered = false
  // an answer given with background tasks running keeps the session open until they report
  const bg = claudeBackground({
    onEvent,
    hold: opts.holdBackground,
    end: (d) => {
      finish(d)
      session.close()
    }
  })

  const done = session
    .send(sdkMessage(opts.prompt, opts.attachments ?? [], { uuid: first }), (ev) => {
      bg.observe(ev)
      const released = pushes.observe(ev)
      const result = stream.handle(ev)
      if (result && !answered) {
        // the notice of a task from an earlier run is answered first: that is not our answer
        if (foreignResult(ev, sentIds)) {
          stream.forget()
          return false
        }
        answered = true
      }
      const turn = released ?? (result && pushes.result(result))
      const d = turn && bg.result(turn)
      if (d) finish(d)
      else if (turn) pushes.reopen()
      return !!d
    })
    .then((err) => {
      // a session that died while waiting for its tasks had already answered
      if (err) finish((err !== 'cancelado' && bg.abandon()) || { kind: 'done', ok: false, text: stream.lastText, error: err })
      bg.dispose()
      const entry = key ? live.get(key) : undefined
      if (!key) session.close()
      else if (entry?.session === session) {
        if (!session.alive) live.delete(key)
        else {
          entry.timer = setTimeout(() => (session.close(), live.delete(key)), IDLE_MS)
          entry.timer.unref?.()
        }
      }
    })

  return {
    done,
    pid: () => session.pid,
    push: (text, atts) => {
      if (finished || atts.some((a) => !folders.has(dirname(a.path)))) return false
      const uuid = randomUUID()
      const read = pushes.add(uuid)
      if (read) sentIds.add(uuid)
      return !!read && session.push(sdkMessage(text, atts, { uuid, priority: 'next' })) && read
    },
    held: () => !finished && bg.held(),
    release: () => bg.release(),
    cancel: () => {
      bg.dispose()
      session.close()
      if (key && live.get(key)?.session === session) live.delete(key)
    }
  }
}

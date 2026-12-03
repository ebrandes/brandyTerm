import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AgentAdapter, AgentEvent, RunHandle, RunOpts } from './types.ts'
import { resolveCli, spawnCli } from './proc.ts'
import { agyArgs, agyInput } from './antigravity-args.ts'
import { projectConfigBlock } from './antigravity-config.ts'
import { createAgyParser } from './antigravity-events.ts'
import { fileListText, projectFiles } from './antigravity-files.ts'
import { supportedPicks } from '../../shared/model-support.ts'
import { agyEnv, probeAgy } from './antigravity-probe.ts'
import { vivoBlock } from './antigravity-vivo.ts'
import { workspaceVivoBlock } from './antigravity-workspace.ts'

/**
 * Antigravity CLI (`agy`) headless, read-only: it reads files of the project and answers. No
 * writes, terminal, connectors or attachments, and no project that defines hooks or MCP; see docs/plans/2026-11-26-antigravity-spike.md.
 */

/** Gemini only: `agy models` also lists other vendors, which have their own agents here */
const MODELS = [
  'gemini-pro-orchestrator-neon',
  'gemini-pro-orchestrator',
  'gemini-pro-orchestrator-argon',
  ...['neon', 'hydrogen'].flatMap((m) => ['xhigh', 'high', 'medium', 'low'].map((e) => `gemini-4-${m}-${e}`)),
  ...['carbon', 'argon'].flatMap((m) => ['high', 'medium', 'low'].map((e) => `gemini-4-${m}-${e}`)),
  ...['high', 'medium', 'low'].map((e) => `gemini-3.8-flash-${e}`)
]

const defaults = { probe: () => probeAgy(), cli: () => resolveCli('agy'), spawn: spawnCli, files: projectFiles, home: homedir, tmp: tmpdir }

export function createAntigravityAdapter(over: Partial<typeof defaults> = {}): AgentAdapter {
  const deps = { ...defaults, ...over }
  return {
    id: 'antigravity',
    models: MODELS,

    async detect() {
      const p = await deps.probe()
      return {
        id: 'antigravity',
        name: 'Antigravity',
        installed: p.found && p.loggedIn,
        found: p.found,
        loggedIn: p.found ? p.loggedIn : undefined,
        version: p.version,
        picks: supportedPicks('antigravity', p.models),
        note: p.found && p.loggedIn ? 'agy headless, só leitura' : p.note
      }
    },

    run(opts: RunOpts, onEvent: (e: AgentEvent) => void): RunHandle {
      // one done per run, whoever sends it: the parser, a refusal or a failure on the way
      let ended = false
      const emit = (e: AgentEvent) => {
        if (ended) return
        ended = e.kind === 'done'
        onEvent(e)
      }
      const fail = (error: string) => emit({ kind: 'done', ok: false, text: '', error })
      let cancelled = false
      let stop = () => {}
      let pid = (): number | undefined => undefined

      const start = async () => {
        // the caller gets its handle before any event
        await null
        // before anything is sent, for every kind of run
        const refused = vivoBlock(opts.cwd, opts.attachments ?? [], deps.home())
        if (refused) return fail(refused)
        const cli = deps.cli()
        if (!cli) return fail('Antigravity CLI (agy) não encontrado')
        // 'none' has no tool of its own here: same deny rules, in an empty folder with nothing to read
        const empty = opts.tools === 'none' ? mkdtempSync(join(deps.tmp(), 'brandy-agy-run-')) : null
        try {
          const linked = empty ? undefined : await workspaceVivoBlock(opts.cwd, deps.home())
          if (cancelled) return fail('cancelado')
          if (linked) return fail(linked)
          const list = empty || opts.sessionId ? '' : fileListText(await deps.files(opts.cwd))
          if (cancelled) return fail('cancelado')
          // last check before agy starts: what the project holds now is what it would run
          const config = projectConfigBlock(empty ?? opts.cwd)
          if (config) return fail(config)
          const system = opts.appendSystem && !opts.sessionId ? `${opts.appendSystem}\n\n` : ''
          const parser = createAgyParser(emit)
          const run = deps.spawn(cli, agyArgs(opts), {
            cwd: empty ?? opts.cwd,
            env: agyEnv(),
            input: agyInput(system + opts.prompt + list),
            onLine: parser.line
          })
          stop = run.cancel
          pid = () => run.pid?.()
          parser.end(await run.done)
        } finally {
          try {
            if (empty) rmSync(empty, { recursive: true, force: true })
          } catch {
            // a leftover empty folder in tmp is harmless
          }
        }
      }

      return {
        pid: () => pid(),
        cancel() {
          cancelled = true
          stop()
        },
        done: start().catch((err) => fail(`Antigravity falhou: ${err instanceof Error ? err.message : String(err)}`))
      }
    }
  }
}

export const antigravityAdapter: AgentAdapter = createAntigravityAdapter()
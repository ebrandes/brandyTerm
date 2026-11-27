import { vivoDirs } from './antigravity-vivo.ts'

/**
 * The only configuration agy runs with, validated in docs/plans/2026-11-26-antigravity-spike.md.
 * `--mode plan` is just an instruction to the model: the protection is in the deny rules. Never add
 * `--add-dir` or `--dangerously-skip-permissions`; the orchestrator refuses `--effort`.
 */

export const AGY_DEFAULT_MODEL = 'gemini-pro-orchestrator-neon'

export function agySettings(home?: string): { permissions: { allow: string[]; deny: string[] } } {
  return {
    permissions: {
      // an empty list, not a missing one: it cancels the user's global allow list
      allow: [],
      deny: [
        ...vivoDirs(home).map((d) => `read_file(${d})`),
        'write_file(*)',
        'command(*)',
        'unsandboxed(*)',
        'mcp(*)',
        'execute_url(*)',
        'read_url(*)'
      ]
    }
  }
}

/** model and conversation come from outside: one starting with '-' would be read as a flag */
function value(what: string, text: string): string {
  if (!/^[A-Za-z0-9][\w.-]*$/.test(text)) throw new Error(`${what} inválido para o Antigravity: ${text}`)
  return text
}

export function agyArgs(opts: { model?: string; sessionId?: string }): string[] {
  const args = ['--mode', 'plan', '--sandbox', '--output-format', 'stream-json', '--input-format', 'stream-json']
  args.push('--print-timeout', '0', '--model', value('modelo', opts.model || AGY_DEFAULT_MODEL), '--settings', JSON.stringify(agySettings()))
  if (opts.sessionId) args.push('--conversation', value('id de conversa', opts.sessionId))
  return args
}

/** the prompt goes through stdin: it can be far longer than a command line */
export const agyInput = (prompt: string): string => JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n'

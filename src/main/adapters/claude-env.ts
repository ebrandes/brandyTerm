const CODE_MODE_VAR = 'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE'

/** the name under which `env` already defines the variable, if it does */
function codeModeKey(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string | undefined {
  // Windows ignores the case of variable names, and a plain copy of process.env does not
  return Object.keys(env).find((k) => env[k] !== undefined && (platform === 'win32' ? k.toUpperCase() : k) === CODE_MODE_VAR)
}

let codeModeOn = (): boolean => true

/** The user's Code Mode setting, read on each run. */
export function setCodeMode(get: () => boolean): void {
  codeModeOn = get
}

/** What every Claude Code process the app starts gets on top of `base`: Code Mode, unless the user turned it off
 *  or already set the variable (any value, even empty). Never for other agents, never written into process.env. */
export function codeModeEnv(base: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  return codeModeOn() && codeModeKey(base, platform) === undefined ? { [CODE_MODE_VAR]: '1' } : {}
}

/** `claude -p` and the Agent SDK only turn Code Mode on from the `env` block of `--settings`: it carries
 *  the same value as the run's environment, so the user's own value still wins. */
export function codeModeSettings(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): { env: Record<string, string> } {
  const key = codeModeKey(env, platform)
  if (key !== undefined) return { env: { [CODE_MODE_VAR]: env[key]! } }
  return { env: codeModeOn() ? { [CODE_MODE_VAR]: '1' } : {} }
}

/** Environment of a Claude run: this process's, plus the chosen account's own variables. */
export function claudeEnv(account: Record<string, string | undefined>, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, ...account }
  if (account.CLAUDE_CODE_OAUTH_TOKEN === undefined) delete env.CLAUDE_CODE_OAUTH_TOKEN
  // TokenEconomizer's tool pruning writes deny rules into the repo's .claude/settings.local.json,
  // which these runs do not load (--setting-sources project): propose only, never edit the repo.
  env.TE_TOOLPRUNE ??= 'propose'
  return { ...env, ...codeModeEnv(env) }
}

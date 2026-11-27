// The newest version each agent's vendor has published, from the same source its installer or
// updater reads. It only reads: nothing is downloaded or installed.
import { parseVersion } from '../shared/semver.ts'
import type { AgentId, AgentInfo } from '../shared/types.ts'

export type LatestVersions = Partial<Record<AgentId, string>>

export interface LatestEnv {
  platform: string
  arch: string
  /** Claude Code's `autoUpdatesChannel` setting: `claude update` follows it */
  claudeChannel(): string | undefined
}

export interface LatestDeps extends LatestEnv {
  /** rejects when offline or when the answer is not a success */
  fetchText(url: string): Promise<string>
  onError?(id: AgentId, error: unknown): void
}

interface Source {
  url: string
  read(body: string): unknown
}

const CLAUDE = 'https://downloads.claude.ai/claude-code-releases/'
const CODEX = 'https://registry.npmjs.org/@openai/codex/latest'
// the address in https://antigravity.google/cli/install.sh and install.ps1
const AGY = 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/'
const AGY_SYSTEMS: Record<string, string> = { darwin: 'darwin', linux: 'linux', win32: 'windows' }
const AGY_ARCHS: Record<string, string> = { arm64: 'arm64', x64: 'amd64' }

const jsonVersion = (body: string): unknown => (JSON.parse(body) as { version?: unknown }).version

export function latestSource(id: AgentId, env: LatestEnv): Source | null {
  if (id === 'claude') return { url: CLAUDE + (env.claudeChannel() === 'stable' ? 'stable' : 'latest'), read: (body) => body }
  if (id === 'codex') return { url: CODEX, read: jsonVersion }
  const system = AGY_SYSTEMS[env.platform]
  const arch = AGY_ARCHS[env.arch]
  return system && arch ? { url: `${AGY}${system}_${arch}.json`, read: jsonVersion } : null
}

const IDS: AgentId[] = ['claude', 'codex', 'antigravity']

/** Each check starts from nothing: an agent whose source fails is left out of the result. */
export function createLatestChecker(deps: LatestDeps): { check(): Promise<LatestVersions> } {
  let running: Promise<LatestVersions> | null = null

  const ask = async (id: AgentId): Promise<[AgentId, string] | null> => {
    try {
      const source = latestSource(id, deps)
      if (!source) return null
      const version = source.read(await deps.fetchText(source.url))
      if (typeof version !== 'string' || !parseVersion(version)) throw new Error('resposta sem versão')
      return [id, version.trim()]
    } catch (error) {
      deps.onError?.(id, error)
      return null
    }
  }

  return {
    check: () =>
      (running ??= Promise.all(IDS.map(ask))
        .then((found) => Object.fromEntries(found.filter((f) => f !== null)) as LatestVersions)
        .finally(() => (running = null)))
  }
}

export const withLatest = (agents: AgentInfo[], latest: LatestVersions): AgentInfo[] =>
  agents.map((a) => ({ ...a, latest: latest[a.id] }))

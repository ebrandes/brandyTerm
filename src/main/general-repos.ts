// Looks for a repository on GitHub with the user's own gh: fixed read-only commands, no shell.
// The model only gives a name; every address that leaves here came from gh.
import { execFile } from 'node:child_process'
import { resolveCli, type ResolvedCli } from './adapters/proc.ts'
import { loginPath } from './connectors/shell-path.ts'
import { compact, validRepoUrl, type RepoQuery } from './general-route.ts'

export interface RepoHit {
  fullName: string
  url: string
  description: string
  private: boolean
}

/** `exact`: the hits are called like the name asked for, not just similar to it */
export type RepoSearch = { repos: RepoHit[]; exact: boolean } | { error: string }

export interface GhResult {
  /** null when it was killed, as on timeout */
  code: number | null
  stdout: string
  stderr: string
}

export interface RepoDeps {
  exec?: (cli: ResolvedCli, args: string[], path: string) => Promise<GhResult>
  path?: () => Promise<string>
  resolve?: (path: string) => ResolvedCli | null
}

const TIMEOUT_MS = 15_000
const MAX_HITS = 6

const run: NonNullable<RepoDeps['exec']> = (cli, args, path) =>
  new Promise((done) => {
    const env = { ...process.env, PATH: path, GH_PROMPT_DISABLED: '1' }
    execFile(cli.cmd, [...cli.prefix, ...args], { env, timeout: TIMEOUT_MS, maxBuffer: 8 << 20, windowsHide: true }, (err, stdout, stderr) =>
      done({ code: !err ? 0 : typeof err.code === 'number' ? err.code : null, stdout, stderr: stderr || (err?.message ?? '') })
    )
  })

// everything the account reaches, organizations included: `gh repo list` only shows the user's own
const MINE = [
  'api',
  'user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member',
  '--paginate',
  '--jq',
  '.[] | {fullName: .full_name, url: .html_url, description: .description, isPrivate: .private}'
]

function hit(raw: unknown): RepoHit | undefined {
  const r = raw as Record<string, unknown> | null
  const fullName = r?.fullName ?? r?.nameWithOwner
  const url = r?.url
  if (typeof fullName !== 'string' || typeof url !== 'string' || !url.startsWith('https://github.com/') || !validRepoUrl(url)) return undefined
  const description = typeof r!.description === 'string' ? r!.description.slice(0, 200) : ''
  return { fullName, url, description, private: r!.isPrivate === true }
}

const json = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
const hits = (list: unknown[]) => list.map(hit).filter((h): h is RepoHit => !!h)

function failure({ code, stderr }: GhResult): string {
  if (/auth login|not logged|HTTP 401|bad credentials/i.test(stderr)) return 'O GitHub CLI não está autenticado: rode `gh auth login` num terminal.'
  if (code === null) return 'O GitHub demorou demais para responder.'
  return `A consulta ao GitHub falhou: ${stderr.trim().split('\n')[0].slice(0, 200) || `código ${code}`}.`
}

export async function findRepos(query: RepoQuery, { exec = run, path = loginPath, resolve = (p) => resolveCli('gh', { path: p }) }: RepoDeps = {}): Promise<RepoSearch> {
  const PATH = await path()
  const cli = resolve(PATH)
  if (!cli) return { error: 'O GitHub CLI (`gh`) não está instalado nesta máquina.' }
  const gh = (args: string[]) => exec(cli, args, PATH)

  const list = await gh(MINE)
  if (list.code !== 0) return { error: failure(list) }
  const mine = hits(list.stdout.split('\n').map((l) => json(l)))
  const want = compact(query.name)
  const repoOf = (h: RepoHit) => compact(h.fullName.split('/')[1] ?? '')
  const found = (repos: RepoHit[], exact: boolean) => ({ repos: repos.slice(0, MAX_HITS), exact })
  const slug = query.name.replace(/ /g, '-')

  let exact = mine.filter((h) => repoOf(h) === want)
  if (query.owner) {
    const full = `${query.owner}/${slug}`
    const same = (h: RepoHit) => h.fullName.toLowerCase() === full.toLowerCase()
    let asked = mine.find(same)
    if (!asked) {
      const view = await gh(['repo', 'view', '--json', 'nameWithOwner,url,description,isPrivate', '--', full])
      asked = view.code === 0 ? hit(json(view.stdout)) : undefined
    }
    if (asked) exact = [asked, ...exact.filter((h) => !same(h))]
  }
  if (exact.length) return found(exact, true)

  const contains = mine.filter((h) => repoOf(h).includes(want) || (repoOf(h).length > 3 && want.includes(repoOf(h))))
  if (contains.length) return found(contains, false)
  // "Dispatcher Prep" is how people say dispatch-prep or dispatcher-app: the start of each long word
  const stems = query.name.split(/[ ._-]+/).map(compact).filter((w) => w.length > 4).map((w) => w.slice(0, 6))
  const score = (h: RepoHit) => stems.filter((s) => repoOf(h).includes(s)).length
  const similar = mine.filter(score).sort((a, b) => score(b) - score(a))
  if (similar.length) return found(similar, false)

  const search = await gh(['search', 'repos', '--limit', '5', '--json', 'fullName,url,description,isPrivate', '--', slug])
  if (search.code !== 0) return { error: failure(search) }
  const all = json(search.stdout)
  const open = hits(Array.isArray(all) ? all : [])
  if (open.length) return found(open, false)
  return { error: `Não achei nenhum repositório chamado ${query.name} no GitHub.` }
}

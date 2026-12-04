import { liveWindow } from '../../shared/account-usage.ts'
import type { ClaudeAccount, LimitWindow } from '../../shared/account-types.ts'

/** What an account card says: one line per limit with its reset, and how old the reading is. */
export interface AccountView {
  lines: string[]
  /** weekly percentage, for the ring and the bar */
  week?: number
  limited: boolean
  /** why the row needs a word besides the ring */
  flag?: 'erro' | 'limite'
  /** only when the reading is old enough to matter */
  age?: string
  /** another entry showing the very same weekly use and reset */
  twin?: string
}

const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const STALE_MIN = 10
const two = (n: number) => String(n).padStart(2, '0')
const pct = (w: LimitWindow) => Math.round(w.utilization * 100)

/** "14:30" today, "ter 08/12 10:00" otherwise. */
export function when(sec: number, nowMs: number): string {
  // the API reports resets like 09:59:59.6
  const d = new Date(Math.round(sec / 60) * 60_000)
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`
  if (d.toDateString() === new Date(nowMs).toDateString()) return time
  return `${DAYS[d.getDay()]} ${two(d.getDate())}/${two(d.getMonth() + 1)} ${time}`
}

function windowLine(name: string, missing: string, w: ReturnType<typeof liveWindow>, nowMs: number): string {
  if (!w) return `${missing} sem dado`
  const tail = w.renewed ? ' · renovada' : w.resetsAt ? ` · renova ${when(w.resetsAt, nowMs)}` : ''
  return `${name} ${pct(w)}%${tail}`
}

function ageText(checkedAt: string | undefined, nowMs: number): string | undefined {
  const min = checkedAt ? Math.floor((nowMs - Date.parse(checkedAt)) / 60_000) : 0
  if (!(min >= STALE_MIN)) return undefined
  if (min < 60) return `lido há ${min} min`
  const hours = Math.floor(min / 60)
  return hours < 48 ? `lido há ${hours} h` : `lido há ${Math.floor(hours / 24)} dias`
}

/** Why an account row is flagged, if it is: a stored error or an active limit. */
export function accountFlag(a: Pick<ClaudeAccount, 'error' | 'limitedUntil'>, nowMs: number): 'erro' | 'limite' | undefined {
  if (a.error) return 'erro'
  return (a.limitedUntil ?? 0) > nowMs / 1000 ? 'limite' : undefined
}

export function accountView(a: ClaudeAccount, all: ClaudeAccount[], nowMs: number): AccountView {
  const now = nowMs / 1000
  const five = liveWindow(a.fiveHour, now)
  const seven = liveWindow(a.sevenDay, now)
  const until = a.limitedUntil ?? 0
  const limited = until > now
  const read = Boolean(five || seven)

  let lines: string[]
  if (a.error) lines = [a.error]
  else if (limited) {
    // a limit that matches no window reset was guessed by the app: do not promise a release
    const real = [five, seven].some((w) => w?.resetsAt && Math.abs(w.resetsAt - until) <= 60)
    lines = [`no limite · ${real ? 'libera' : 'tenta de novo'} ${when(until, nowMs)}`]
  } else if (read) lines = [windowLine('5h', '5h', five, nowMs), windowLine('sem', 'semana', seven, nowMs)]
  else lines = [a.checking ? 'lendo limites…' : 'limites ainda não lidos']

  const sameWeek = (b: ClaudeAccount) => {
    const other = b.id !== a.id ? liveWindow(b.sevenDay, now) : undefined
    return Boolean(seven?.resetsAt && other?.resetsAt && Math.abs(other.resetsAt - seven.resetsAt) <= 60 && pct(other) === pct(seven))
  }
  const twin = seven && seven.utilization > 0 ? all.find(sameWeek)?.label : undefined

  const flag = accountFlag(a, nowMs)
  return { lines, week: seven ? pct(seven) : undefined, limited, flag, age: read ? ageText(a.checkedAt, nowMs) : undefined, twin }
}

function readAt(checkedAt: string): string {
  const d = new Date(checkedAt)
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** What hovering an account row says: plan, each limit with its reset, and when it was read. */
export function accountTip(a: ClaudeAccount, all: ClaudeAccount[], nowMs: number) {
  const { lines, age, twin, flag } = accountView(a, all, nowMs)
  const notes: string[] = []
  if (a.checkedAt) notes.push(age ? `${age} (${readAt(a.checkedAt)})` : `lido em ${readAt(a.checkedAt)}`)
  if (twin) notes.push(`mesmos limites de ${twin}`)
  return { plan: a.plan, rows: lines, notes, flag }
}

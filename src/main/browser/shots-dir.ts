// Where the screenshots of this run go, inside the app's data folder, and their cleanup.
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { alive } from '../connectors/socket-sweep.ts'

export const shotsDir = (userData: string, pid: number): string => join(userData, `browser-shots-${pid}`)

export function removeShots(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // a file still in use stays for the next start
  }
}

/** removes the folders earlier runs left behind; pids still running keep theirs */
export function sweepShots(userData: string, me: number, isAlive: (pid: number) => boolean = alive): void {
  let names: string[]
  try {
    names = readdirSync(userData)
  } catch {
    return
  }
  for (const name of names) {
    const m = /^browser-shots-(\d+)$/.exec(name)
    if (m && Number(m[1]) !== me && !isAlive(Number(m[1]))) removeShots(join(userData, name))
  }
}

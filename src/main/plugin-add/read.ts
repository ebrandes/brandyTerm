import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export type Json = Record<string, unknown>

export const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

/** The text of a file, or '' when it can't be read or is too big to be a manifest or a prompt. */
export function readText(file: string): string {
  try {
    const st = statSync(file)
    return st.isFile() && st.size < 1024 * 1024 ? readFileSync(file, 'utf8') : ''
  } catch {
    return ''
  }
}

/** undefined when the file is missing or isn't a JSON object */
export function readObject(file: string): Json | undefined {
  try {
    const v: unknown = JSON.parse(readText(file))
    return isObject(v) ? v : undefined
  } catch {
    return undefined
  }
}

export const manifestPath = (dir: string) => join(dir, '.claude-plugin', 'plugin.json')
export const marketPath = (dir: string) => join(dir, '.claude-plugin', 'marketplace.json')
export const hasManifest = (dir: string) => existsSync(manifestPath(dir))

const frontmatter = (text: string) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''

/** One scalar of a markdown frontmatter (`name:`, `description:`). */
export function frontField(text: string, field: string): string | undefined {
  const m = new RegExp(`^${field}:[ \\t]*(.+)$`, 'm').exec(frontmatter(text))
  const v = m?.[1].trim().replace(/^["']|["']$/g, '')
  return v && !/^[>|]-?$/.test(v) ? v : undefined
}

/** True when using this markdown runs a command: inline !`cmd`, a ```! block or hooks in the frontmatter. */
export const runsCommands = (text: string): boolean =>
  /(^|\s)!`[^`]+`/.test(text) || /^```!/m.test(text) || /^hooks[ \t]*:/m.test(frontmatter(text))

// Which theme the phone wears: the one of the computer being looked at. Pure.
import type { ThemeId } from '../../../shared/themes.ts'

export interface ThemedMachine { id: string; theme?: ThemeId }

/**
 * On a computer's screens, that computer's theme; on the lists of computers, the first one known.
 * Undefined keeps the current one (a computer that has not answered yet).
 */
export function pickTheme(machines: ThemedMachine[], viewed?: string): ThemeId | undefined {
  if (viewed) return machines.find(m => m.id === viewed)?.theme
  return machines.find(m => m.theme)?.theme
}

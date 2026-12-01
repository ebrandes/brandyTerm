// "/plugins", "/skills" and "/mcps" typed in the composer open a window in the app and never reach
// the model. Only the bare command counts: anything else is sent as before.
import type { SlashCommand } from './types.ts'

export type PanelKind = 'plugins' | 'skills' | 'mcps'

export const PANEL_COMMANDS: (SlashCommand & { name: PanelKind })[] = [
  { name: 'plugins', description: 'Mostra os plugins disponíveis aqui (não envia mensagem).', source: 'app' },
  { name: 'skills', description: 'Mostra as skills disponíveis aqui (não envia mensagem).', source: 'app' },
  { name: 'mcps', description: 'Mostra os conectores e servidores MCP disponíveis aqui (não envia mensagem).', source: 'app' }
]

const byName = (name: string) => PANEL_COMMANDS.find((c) => c.name === name)?.name ?? null

export function parsePanelCommand(text: string): PanelKind | null {
  const m = /^\/([a-z]+)$/i.exec(text.trim())
  return m ? byName(m[1].toLowerCase()) : null
}

/** What the "/" menu offers: the three first; a same-named command found elsewhere gives way. */
export function withPanelCommands(found: SlashCommand[]): SlashCommand[] {
  return [...PANEL_COMMANDS, ...found.filter((c) => !byName(c.name))]
}

export function panelOfSuggestion(c: SlashCommand): PanelKind | null {
  return c.source === 'app' ? byName(c.name) : null
}

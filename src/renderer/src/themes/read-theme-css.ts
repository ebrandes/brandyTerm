// Lê as variáveis de cada tema direto dos arquivos CSS. Usado só pelos testes.
import { readFileSync } from 'node:fs'
import { THEMES } from '../../../shared/themes.ts'
import type { ThemeId } from '../../../shared/themes.ts'

export function readThemeCss(): Record<ThemeId, Map<string, string>> {
  const css = ['dark.css', 'flat.css', 'light.css']
    .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const themes = Object.fromEntries(THEMES.map((t) => [t.id, new Map<string, string>()])) as Record<ThemeId, Map<string, string>>
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const id = /data-theme='([^']+)'/.exec(selector!)?.[1] as ThemeId | undefined
    if (!id || !themes[id]) throw new Error(`bloco sem tema: ${selector!.trim()}`)
    for (const declaration of body!.split(';')) {
      const colon = declaration.indexOf(':')
      if (colon > 0) themes[id].set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim())
    }
  }
  return themes
}

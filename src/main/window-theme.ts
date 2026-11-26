// A cor da janela antes de a página pintar. O tema escolhido mora no renderer (localStorage), que o
// processo principal não lê: este arquivo é a cópia dele. Sem import do electron.
import { readFileSync, writeFileSync } from 'node:fs'
import { themeOf, type ThemeInfo } from '../shared/themes.ts'

export function loadWindowTheme(file: string): ThemeInfo {
  try {
    return themeOf((JSON.parse(readFileSync(file, 'utf8')) as { theme?: unknown } | null)?.theme)
  } catch {
    return themeOf(undefined)
  }
}

export function saveWindowTheme(file: string, value: unknown): ThemeInfo {
  const info = themeOf(value)
  try {
    writeFileSync(file, JSON.stringify({ theme: info.id }))
  } catch (e) {
    // só a cor do primeiro quadro se perde: o tema em si continua valendo
    console.error('[theme]', e)
  }
  return info
}

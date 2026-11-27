// Catálogo dos temas. As cores da interface ficam em renderer/src/themes/*.css;
// aqui só o que o código precisa saber sem ler CSS.

export type ThemeId = 'brandy' | 'brandy-flat' | 'meia-noite' | 'conhaque' | 'grafite' | 'papel' | 'claro'

export interface ThemeInfo {
  id: ThemeId
  name: string
  light: boolean
  /** Cor da janela antes de a página pintar e dos botões da barra de título (fora do macOS). */
  window: { background: string; symbol: string }
}

const BRANDY: ThemeInfo = { id: 'brandy', name: 'Brandy', light: false, window: { background: '#17121c', symbol: '#cfc6dc' } }

export const THEMES: readonly ThemeInfo[] = [
  BRANDY,
  { id: 'brandy-flat', name: 'Brandy Flat', light: false, window: { background: '#1d1d26', symbol: '#f0f0f6' } },
  { id: 'meia-noite', name: 'Meia-noite', light: false, window: { background: '#0f1626', symbol: '#e4ebfa' } },
  { id: 'conhaque', name: 'Conhaque', light: false, window: { background: '#1a1310', symbol: '#f3e9df' } },
  { id: 'grafite', name: 'Grafite', light: false, window: { background: '#161616', symbol: '#f5f5f5' } },
  { id: 'papel', name: 'Papel', light: true, window: { background: '#f7f2e9', symbol: '#2e2720' } },
  { id: 'claro', name: 'Claro', light: true, window: { background: '#ffffff', symbol: '#1c1c24' } },
]

export function themeOf(value: unknown): ThemeInfo {
  return THEMES.find((t) => t.id === value) ?? BRANDY
}

import { useSyncExternalStore } from 'react'
import type { ThemeId } from '../../shared/themes.ts'
import { createThemeStore } from './theme-store.ts'

const storage = () => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

// criado no import: o tema entra antes do primeiro desenho (a CSP não deixa pôr script no HTML)
export const themeStore = createThemeStore({ storage: storage(), root: document.documentElement })

export const useTheme = (): ThemeId => useSyncExternalStore(themeStore.subscribe, themeStore.get)

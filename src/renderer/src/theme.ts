import { useSyncExternalStore } from 'react'
import type { ThemeId } from '../../shared/themes.ts'
import { api } from './api.ts'
import { report } from './notice.ts'
import { createThemeStore, createThemeSync } from './theme-store.ts'

const storage = () => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

// criado no import: o tema entra antes do primeiro desenho (a CSP não deixa pôr script no HTML)
export const themeStore = createThemeStore({ storage: storage(), root: document.documentElement })

// o processo principal guarda uma cópia, para a janela já abrir na cor do tema
const tellWindow = (id: ThemeId): void => void api.setWindowTheme(id).catch(report)
tellWindow(themeStore.get())
themeStore.subscribe(tellWindow)

/** called with the theme of the settings file each time the state brings it */
export const syncTheme = createThemeSync(themeStore, (id) => void api.setSettings({ theme: id }).catch(report))

export const useTheme = (): ThemeId => useSyncExternalStore(themeStore.subscribe, themeStore.get)

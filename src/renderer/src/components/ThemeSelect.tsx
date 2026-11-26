import { THEMES, themeOf } from '../../../shared/themes.ts'
import { themeStore, useTheme } from '../theme.ts'

export function ThemeSelect() {
  const theme = useTheme()
  return (
    <label className="overview-footer-row" title="Tema da interface, salvo neste computador">
      <span>Tema</span>
      <select value={theme} onChange={(e) => themeStore.set(themeOf(e.target.value).id)}>
        {THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}

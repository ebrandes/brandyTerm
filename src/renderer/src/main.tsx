import { createRoot } from 'react-dom/client'
import { App } from './App'
import { api } from './api'
import './theme.ts'
import './fonts/fonts.css'
import './themes/dark.css'
import './themes/flat.css'
import './themes/light.css'
import './themes/project-colors.css'
import './styles.css'
import './themes/flat-overrides.css'
import { guardWindowDrops } from './dropped-files.ts'

document.documentElement.dataset.platform = api.platform ?? 'win32'
guardWindowDrops(window)
createRoot(document.getElementById('root')!).render(<App />)

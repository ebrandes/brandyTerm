import { createRoot } from 'react-dom/client'
import { App } from './App'
import { api } from './api'
import './theme.ts'
import './themes/dark.css'
import './themes/flat.css'
import './themes/light.css'
import './styles.css'
import './themes/flat-overrides.css'

document.documentElement.dataset.platform = api.platform ?? 'win32'
createRoot(document.getElementById('root')!).render(<App />)

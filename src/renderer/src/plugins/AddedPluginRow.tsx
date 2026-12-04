import type { UserPlugin } from '../types'
import { api } from '../api'
import { report } from '../notice'
import { countLine } from '../plugin-list'
import { Toggle } from '../components/Toggle'
import { HOOKS_TIP } from '../components/UserPluginsPanel'
import { RemoveAddedButton } from './RemoveAddedButton'
import '../components/userplugins.css'

/** A package installed by the app, in the sidebar "Plugins" section. */
export function AddedPluginRow({ plugin: p }: { plugin: UserPlugin }) {
  const tip = [p.description, p.source && `Origem: ${p.source}`, p.mcp && 'O MCP deste plugin não é carregado nas threads.']
    .filter(Boolean)
    .join('\n')
  return (
    <div className="up-row added-row" title={tip} data-row>
      <span className="up-text">
        <span className="up-name">
          {p.name}
          {p.hooks && <span className="up-tag warn" title={HOOKS_TIP}>hooks</span>}
        </span>
        <span className="up-sub">{countLine(p)}</span>
      </span>
      <RemoveAddedButton id={p.id} name={p.name} />
      <Toggle on={p.on} label={`Usar ${p.name} nas threads`} onChange={(on) => void api.setUserPlugin({ id: p.id, on }).catch(report)} />
    </div>
  )
}

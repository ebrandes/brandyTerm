import { useState } from 'react'
import type { AppSettings } from '../types'
import { api } from '../api'
import { report } from '../notice'
import { applyPasted, copyJson, shownJson, type SettingsNote } from '../settings-json.ts'

interface Props {
  settings?: AppSettings
  onNote: (note: SettingsNote | undefined) => void
}

/** the settings as text: copy it here, paste it in another BrandyTerm */
export function SettingsJsonView({ settings, onNote }: Props) {
  const [pasted, setPasted] = useState('')
  const json = shownJson(settings)

  const copy = async () => onNote(await copyJson(json, (t) => navigator.clipboard.writeText(t)))
  const apply = async () => {
    const r = await applyPasted(pasted, (t) => api.settingsFile.applyText(t))
    onNote(r.note)
    if (r.clear) setPasted('')
  }

  return (
    <div className="settings-json">
      <section>
        <div className="settings-json-head">
          <h4 id="settings-json-now">settings.json atual</h4>
          <button className="settings-btn" onClick={() => void copy().catch(report)} disabled={!json}>Copiar</button>
        </div>
        <textarea aria-labelledby="settings-json-now" value={json} readOnly rows={12} spellCheck={false} />
      </section>
      <section>
        <div className="settings-json-head">
          <h4 id="settings-json-paste">Colar de outro BrandyTerm</h4>
          <button className="settings-btn accent" onClick={() => void apply().catch(report)} disabled={!pasted.trim()}>Aplicar</button>
        </div>
        <textarea
          aria-labelledby="settings-json-paste"
          value={pasted}
          onChange={(e) => { setPasted(e.target.value); onNote(undefined) }}
          placeholder='{ "theme": "brandy-flat", "codeMode": true }'
          rows={6}
          spellCheck={false}
        />
      </section>
    </div>
  )
}

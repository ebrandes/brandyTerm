import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { AppSettings, Project } from '../types'
import { api } from '../api'
import { platformTexts } from '../settings-labels.ts'
import type { SettingsNote } from '../settings-json.ts'
import { SettingsFooter } from './SettingsFooter'
import { SettingsJsonView } from './SettingsJsonView'
import { SettingsOptions } from './SettingsOptions'
import './settings-modal.css'

interface Props {
  project: Project
  settings?: AppSettings
  /** remote access is on or another machine is paired (showRemoteToggle) */
  showRemote: boolean
  onClose: () => void
}

export function SettingsModal({ project, settings, showRemote, onClose }: Props) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const texts = platformTexts(api.platform)
  const [asJson, setAsJson] = useState(false)
  const [note, setNote] = useState<SettingsNote>()
  const switchView = () => {
    setAsJson((on) => !on)
    setNote(undefined)
  }

  return (
    <div className="modal-back settings-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="Configurações">
        <header className="settings-head">
          <h3>Configurações</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar" title="Fechar" autoFocus>
            <X size={16} />
          </button>
        </header>
        {/* the key starts each view at the top, not at the other one's scroll */}
        <div className="settings-body" key={asJson ? 'json' : 'options'}>
          {asJson
            ? <SettingsJsonView settings={settings} onNote={setNote} />
            : <SettingsOptions project={project} settings={settings} showRemote={showRemote} />}
        </div>
        <SettingsFooter path={texts.settingsPath} note={note} onNote={setNote}>
          <button className="settings-toggle" onClick={switchView}>{asJson ? 'Voltar às opções' : 'Ver como JSON'}</button>
        </SettingsFooter>
      </div>
    </div>
  )
}

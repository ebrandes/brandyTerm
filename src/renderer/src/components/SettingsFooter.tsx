import type { ReactNode } from 'react'
import { api } from '../api'
import { report } from '../notice'
import { importSummary } from '../settings-labels.ts'
import type { SettingsNote } from '../settings-json.ts'

interface Props {
  path: string
  note?: SettingsNote
  onNote: (note: SettingsNote | undefined) => void
  /** what sits at the right end of the button row */
  children: ReactNode
}

/** always on screen: taking the settings file to another computer, editing it by hand and what happened */
export function SettingsFooter({ path, note, onNote, children }: Props) {
  const say = (text: string, failed = false) => onNote(text ? { text, failed } : undefined)

  const exportFile = async () => {
    const r = await api.settingsFile.export()
    say(r.ok ? 'Configurações exportadas.' : (r.error ?? ''), !r.ok)
  }
  const importFile = async () => {
    const r = await api.settingsFile.import()
    say(importSummary(r), !r.ok)
  }
  const openFile = async () => {
    const r = await api.settingsFile.open()
    say(r.ok ? '' : (r.error ?? ''), true)
  }

  return (
    <footer className="settings-foot">
      {/* the region stays mounted so screen readers announce what arrives in it */}
      <p className={note?.failed ? 'settings-result failed' : 'settings-result'} role="status">
        {note?.text}
      </p>
      <div className="settings-buttons">
        <button onClick={() => void exportFile().catch(report)}>Exportar</button>
        <button onClick={() => void importFile().catch(report)}>Importar</button>
        <button onClick={() => void openFile().catch(report)}>Abrir arquivo</button>
        <span className="settings-spacer" />
        {children}
      </div>
      <p className="settings-note">
        <code>{path}</code>
        <br />
        Edição à mão vale ao voltar para o app. Exportar não inclui senhas, tokens, pastas deste computador nem threads.
      </p>
    </footer>
  )
}

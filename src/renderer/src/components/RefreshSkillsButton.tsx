import { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { api } from '../api'

/** Header icon of "Skills": reads what is installed again. The list also updates by itself. */
export function RefreshSkillsButton() {
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    setBusy(true)
    try {
      // the read is instant: without a floor the spinner would only flicker
      await Promise.all([api.refreshSkills(), new Promise((r) => setTimeout(r, 400))])
    } finally {
      setBusy(false)
    }
  }
  const label = busy ? 'Atualizando skills…' : 'Atualizar skills'
  return (
    <button className="icon-btn" onClick={() => void refresh()} disabled={busy} aria-label={label} aria-busy={busy} title={label}>
      {busy ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
    </button>
  )
}

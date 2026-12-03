import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '../api'

/** Button of the open "Skills" section: reads what is installed again. The list also updates by itself. */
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
  const label = busy ? 'Atualizando…' : 'Atualizar'
  const tip = busy ? 'Atualizando skills…' : 'Atualizar skills'
  return (
    <button className="side-tool" onClick={() => void refresh()} disabled={busy} aria-label={tip} aria-busy={busy} title={tip}>
      {busy && <Loader2 size={11} className="spin" aria-hidden />}
      {label}
    </button>
  )
}

import { useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { api } from '../api'
import { report, showNotice } from '../notice'
import './plugins.css'

/** Removes a package the app installed. The first click only asks; leaving the button cancels. */
export function RemoveAddedButton({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const click = async () => {
    if (!asking) return setAsking(true)
    setBusy(true)
    try {
      const r = await api.pluginAdd.remove(id)
      if (!r.ok) showNotice(r.erro)
      else if (r.aviso) showNotice(r.aviso)
    } catch (e) {
      report(e)
    }
    setBusy(false)
    setAsking(false)
  }
  const label = asking ? `Confirmar a remoção de ${name}` : `Remover ${name}`
  return (
    <button
      className={`icon-btn sm added-remove${asking ? ' asking' : ''}`}
      disabled={busy}
      aria-label={label}
      title={label}
      onClick={() => void click()}
      onBlur={() => setAsking(false)}
      onMouseLeave={() => setAsking(false)}
    >
      {busy ? <Loader2 size={13} className="spin" /> : asking ? 'Remover?' : <Trash2 size={13} />}
    </button>
  )
}

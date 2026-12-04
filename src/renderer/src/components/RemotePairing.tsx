import { useState } from 'react'
import { ChevronDown, CircleHelp, Monitor, Plus, Smartphone } from 'lucide-react'
import type { PhonePairing } from '../../../shared/remote/machine.ts'
import { clock } from '../machine-groups'
import { api } from '../api'
import { PhoneCode } from './PhonePair'
import { PairWarning } from './PairWarning'
import { usePairingWindow } from './use-pairing-window'

const HELP =
  'Parear dois computadores vale nos dois sentidos: cada um vê e comanda os projetos visíveis do outro, e o Acesso remoto fica ligado nos dois. O celular só controla.'

function ComputerCode({ code, left, onClose }: { code: string; left: number; onClose: () => void }) {
  return (
    <div className="rp-code-box">
      <div className="rp-code" aria-label="Código de pareamento">
        {code.split('-').map((g, i) => <span key={i}>{g}</span>)}
      </div>
      <p className="rp-hint">Digite este código no outro computador</p>
      <PairWarning />
      <div className="rp-code-foot">
        <span className="rp-count">{clock(left)}</span>
        <button className="rp-link" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  )
}

/** One "Parear" button for both kinds of device, with the explanation behind the "?". */
export function RemotePairing() {
  const phone = usePairingWindow<PhonePairing>(() => api.remote.openPhonePairing())
  const computer = usePairingWindow(() => api.remote.openPairing())
  const [choosing, setChoosing] = useState(false)
  const pick = (start: () => Promise<void>) => {
    setChoosing(false)
    void start()
  }
  const error = phone.error ?? computer.error
  return (
    <div className="rp-pair" onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setChoosing(false)
    }}>
      <div className="rp-pair-bar">
        <button className="rp-btn rp-pair-btn" onClick={() => setChoosing((v) => !v)} aria-expanded={choosing}>
          <Plus size={13} />
          Parear
          <ChevronDown size={12} className={choosing ? 'rp-flip' : undefined} />
        </button>
        <button className="rp-help" aria-label="Como funciona o pareamento" aria-describedby="rp-help-tip">
          <CircleHelp size={14} />
        </button>
        <span className="rp-tip" role="tooltip" id="rp-help-tip">{HELP}</span>
      </div>
      {choosing && (
        <div className="rp-menu">
          <button onClick={() => pick(phone.start)}>
            <Smartphone size={13} />
            <span>Celular</span>
            <small>QR code</small>
          </button>
          <button onClick={() => pick(computer.start)}>
            <Monitor size={13} />
            <span>Computador</span>
            <small>código</small>
          </button>
        </div>
      )}
      {phone.shown && <PhoneCode shown={phone.shown} left={phone.left} onClose={phone.cancel} />}
      {computer.shown && <ComputerCode code={computer.shown} left={computer.left} onClose={computer.cancel} />}
      {error && <p className="rp-error">{error}</p>}
    </div>
  )
}

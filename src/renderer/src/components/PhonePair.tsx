// The phone's pairing code: the QR with the page address, plus the characters typed on the phone.
import { useMemo } from 'react'
import qrcode from 'qrcode-generator'
import type { PhonePairing } from '../../../shared/remote/machine.ts'
import { clock } from '../machine-groups'

const PHONE_WARNING =
  'O celular pareado vê os projetos desta máquina, manda mensagens às threads e aprova comandos. A página vai por HTTP: use só numa rede em que você confia.'

/** blank modules around the code, which readers need */
const QUIET = 4

function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    let d = ''
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`
    }
    return { size: n + QUIET * 2, path: d }
  }, [text])
  return (
    <svg className="rp-qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code de pareamento">
      <rect width={size} height={size} fill="#fff" /> {/* cor fixa: a câmera precisa de fundo branco */}
      <path d={path} fill="#000" /> {/* cor fixa: e de módulos pretos, em qualquer tema */}
    </svg>
  )
}

export function PhoneCode({ shown, left, onClose }: { shown: PhonePairing; left: number; onClose: () => void }) {
  return (
    <div className="rp-code-box">
      <Qr text={shown.url} />
      <p className="rp-hint">Leia o QR com a câmera do celular, na mesma rede ({shown.address}), e digite:</p>
      <div className="rp-code rp-typed" aria-label="Código a digitar no celular"><span>{shown.typed}</span></div>
      <p className="rp-warn" role="note">{PHONE_WARNING}</p>
      <div className="rp-code-foot">
        <span className="rp-count">{clock(left)}</span>
        <button className="rp-link" onClick={onClose}>Fechar</button>
      </div>
    </div>
  )
}

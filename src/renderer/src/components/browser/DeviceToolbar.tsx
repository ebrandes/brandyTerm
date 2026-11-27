import { useEffect, useState } from 'react'
import { RotateCcwSquare } from 'lucide-react'
import type { BrowserDeviceChoice } from '../../../../shared/browser-types.ts'
import { clampSide, DEVICE_PRESETS, presetOf, resolveDevice, RESPONSIVE, rotate } from '../../../../shared/browser-devices.ts'
import { api } from '../../api'

const OFF = 'off'
const set = (device: BrowserDeviceChoice | null) => void api.browser.setDevice(device)

/** one side of the screen; applied on Enter or when leaving the field */
function Side({ value, label, onCommit }: { value?: number; label: string; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value ?? ''))
  useEffect(() => setText(String(value ?? '')), [value])
  const commit = () => {
    const n = clampSide(Number(text))
    if (!text || value === undefined) return setText(String(value ?? ''))
    setText(String(n))
    if (n !== value) onCommit(n)
  }
  return (
    <input
      className="browser-side" type="number" aria-label={label} placeholder="auto" value={text} disabled={value === undefined}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
    />
  )
}

/** like the device toolbar of Chrome DevTools */
export function DeviceToolbar({ device, scale }: { device: BrowserDeviceChoice | null; scale: number }) {
  // a free size keeps being mobile or desktop, as what it came from
  const mobile = device ? resolveDevice(device).touch : true
  const resize = (width: number, height: number) => set({ id: RESPONSIVE, width, height, mobile })
  const choose = (id: string) => {
    if (id === OFF) return set(null)
    const preset = presetOf(id)
    if (preset) return set({ id, width: preset.width, height: preset.height })
    resize(device?.width ?? 390, device?.height ?? 844)
  }

  return (
    <div className="browser-devices">
      <select value={device?.id ?? OFF} onChange={(e) => choose(e.target.value)} aria-label="Aparelho">
        <option value={OFF}>Sem emulação (janela inteira)</option>
        <option value={RESPONSIVE}>Responsivo</option>
        {DEVICE_PRESETS.map((d) => <option key={d.id} value={d.id}>{d.label} — {d.width} × {d.height}</option>)}
      </select>
      {device?.id === RESPONSIVE && (
        <select
          className="browser-kind" value={mobile ? 'mobile' : 'desktop'} aria-label="Tipo de aparelho"
          onChange={(e) => set({ ...device, mobile: e.target.value === 'mobile' })}
        >
          <option value="mobile">Celular (toque)</option>
          <option value="desktop">Computador</option>
        </select>
      )}
      {/* typing a size leaves the preset: the screen is then free, as in DevTools */}
      <Side value={device?.width} label="Largura" onCommit={(w) => device && resize(w, device.height)} />
      <span aria-hidden="true">×</span>
      <Side value={device?.height} label="Altura" onCommit={(h) => device && resize(device.width, h)} />
      <button
        className="icon-btn" disabled={!device} aria-label="Girar" title="Girar"
        onClick={() => device && set(rotate(device))}
      >
        <RotateCcwSquare size={15} />
      </button>
      {device && <span className="browser-scale">{Math.round(scale * 100)}%</span>}
    </div>
  )
}

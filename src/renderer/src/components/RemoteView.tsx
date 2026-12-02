import { useEffect, useState } from 'react'
import { remoteView } from '../remote/remote-view-store'
import type { ViewState } from '../remote/remote-view'
import { api } from '../api'
import { bindEscape } from './confirm-dismiss'
import { Frame } from './ArtifactFrame'
import { MediaView } from './MediaView'
import { RemoteGrantConfirm } from './RemoteGrantConfirm'
import './artifact.css'
import './artifact-viewer.css'

const close = () => remoteView.close()

function useMachineName(machineId: string): string {
  const [name, setName] = useState('outra máquina')
  useEffect(() => {
    let alive = true
    void api.remote.hosts().then((hosts) => {
      const found = hosts.find((h) => h.machine.id === machineId)
      if (alive && found) setName(found.machine.name)
    }).catch(() => {})
    return () => {
      alive = false
    }
  }, [machineId])
  return name
}

function Body({ state }: { state: ViewState }) {
  if (state.step === 'error') return <p className="art-note" role="alert">{state.message}</p>
  if (state.step !== 'open') return <p className="art-note">Procurando o arquivo…</p>
  const { url, file, path } = state
  // its own origin, scripts only: it reaches its folder and nothing of the app
  if (file.kind === 'page') return <iframe key={url} className="art-frame" sandbox="allow-scripts" src={url} title={path} />
  if (file.kind === 'other') return <p className="art-note">Não há prévia para este tipo de arquivo ({file.mime}).</p>
  return <MediaView key={url} src={url} kind={file.kind} name={path} />
}

/** A file of a paired machine, read from there as it plays; Esc or a click outside closes it. */
export default function RemoteView({ state }: { state: ViewState }) {
  const machine = useMachineName(state.machineId)
  useEffect(() => {
    const unbind = bindEscape(window, close)
    // keys typed inside the sandboxed iframe never reach the app: keep focus here
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement?.tagName === 'IFRAME') document.querySelector<HTMLElement>('.art-close')?.focus()
      })
    window.addEventListener('blur', onBlur)
    return () => {
      unbind()
      window.removeEventListener('blur', onBlur)
    }
  }, [])
  if (state.step === 'grant')
    return (
      <RemoteGrantConfirm
        machine={machine} dir={state.dir} busy={state.busy} error={state.error}
        onCancel={close} onConfirm={() => void remoteView.confirm()}
      />
    )
  const name = state.path.split(/[\\/]/).filter(Boolean).pop() ?? state.path
  return (
    <Frame title={name} sub={`${machine} · ${state.path}`} onClose={close}>
      <Body state={state} />
    </Frame>
  )
}

import { useEffect, useState } from 'react'
import type { BrowserImportInfo, BrowserImportResult } from '../../../../shared/browser-types.ts'
import { api } from '../../api'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function describe(r: BrowserImportResult): string {
  if (!r.ok) return r.error
  const skipped = r.cookiesSkipped + r.passwordsSkipped
  return `Importado: ${plural(r.cookies, 'cookie', 'cookies')} e ${plural(r.passwords, 'senha', 'senhas')}.` +
    (skipped ? ` Ficaram de fora ${plural(skipped, 'item', 'itens')} (vencidos, particionados ou ilegíveis).` : '') +
    ' Recarregue a página para entrar logado.'
}

/** the import only ever starts from the button here */
export function ImportPanel({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<BrowserImportInfo | null>(null)
  const [profileId, setProfileId] = useState('')
  const [cookies, setCookies] = useState(true)
  const [passwords, setPasswords] = useState(true)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string>()
  const [erasing, setErasing] = useState(false)

  const load = () => api.browser.importInfo().then((i) => {
    setInfo(i)
    setProfileId((p) => p || i.profiles[0]?.id || '')
  })
  useEffect(() => { void load() }, [])

  const run = async () => {
    setBusy(true)
    setResult(undefined)
    try {
      setResult(describe(await api.browser.importChrome({ profileId, cookies, passwords })))
    } catch {
      setResult('A importação falhou.')
    } finally {
      setBusy(false)
      void load()
    }
  }

  return (
    <div className="browser-import">
      <h3>Importar logins do Chrome</h3>
      {!info && <p>Carregando…</p>}
      {info && !info.supported && <p className="browser-import-note">{info.reason}</p>}
      {info?.supported && (
        <>
          <p>
            O macOS vai pedir acesso ao item “Chrome Safe Storage” do Keychain. Prefira <b>Permitir</b>: com
            “Sempre Permitir”, outros programas que usem o comando <code>security</code> passam a ler a chave sem perguntar.
            Os dados ficam só neste computador; as senhas, criptografadas.
          </p>
          <label>
            Perfil
            <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              {info.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label><input type="checkbox" checked={cookies} onChange={(e) => setCookies(e.target.checked)} /> Cookies (sessões abertas)</label>
          <label><input type="checkbox" checked={passwords} onChange={(e) => setPasswords(e.target.checked)} /> Senhas salvas</label>
        </>
      )}
      {result && <p role="status">{result}</p>}
      <p className="browser-import-count">{plural(info?.savedPasswords ?? 0, 'senha guardada', 'senhas guardadas')} neste navegador.</p>
      <div className="browser-import-actions">
        <button
          className="browser-btn danger" disabled={busy}
          onClick={() => {
            if (!erasing) return setErasing(true)
            setErasing(false)
            void api.browser.clearData().then(() => { setResult('Cookies, dados de sites e senhas apagados.'); return load() })
          }}
        >
          {erasing ? 'Confirmar: apagar tudo' : 'Apagar dados do navegador'}
        </button>
        <button className="browser-btn" onClick={onClose}>Voltar à página</button>
        {info?.supported && (
          <button className="primary" disabled={busy || !profileId || (!cookies && !passwords)} onClick={() => void run()}>
            {busy ? 'Importando…' : 'Importar'}
          </button>
        )}
      </div>
    </div>
  )
}

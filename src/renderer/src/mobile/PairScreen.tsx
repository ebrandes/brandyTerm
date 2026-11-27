// The first pairing, opened by the QR code: only the short code shown on the computer is typed.
import { useState } from 'react'
import { TYPED_CHARS, type PhoneLink } from '../../../shared/remote/phone-link.ts'
import type { Identity } from './identity.ts'
import type { SavedHost } from './hosts-store.ts'
import { pairError, pairFromLink } from './pair.ts'
import { Header, useAction } from './ui.tsx'

export function PairScreen({ identity, link, onPaired, onCancel }: {
  identity: Identity; link: PhoneLink; onPaired: (host: SavedHost) => void; onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const { busy, error, run } = useAction()
  const ready = typed.replace(/[^0-9a-z]/gi, '').length === TYPED_CHARS
  const submit = (): void => {
    void run(async () => {
      try {
        onPaired(await pairFromLink(identity, link, typed, location.host))
      } catch (e) {
        throw new Error(pairError(e))
      }
    })
  }
  return (
    <>
      <Header title="Parear com o computador" />
      <form className="m-body" onSubmit={e => { e.preventDefault(); submit() }}>
        <p>Digite o código de {TYPED_CHARS} caracteres que aparece no computador, junto do QR code.</p>
        <input
          className="m-code" value={typed} onChange={e => setTyped(e.target.value.toUpperCase())}
          autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false}
          maxLength={TYPED_CHARS + 2} aria-label="Código de pareamento" autoFocus
        />
        {error && <p className="m-error">{error}</p>}
        <button className="m-btn primary" disabled={!ready || busy}>{busy ? 'Pareando…' : 'Parear'}</button>
        <button type="button" className="m-btn link" onClick={onCancel}>Cancelar</button>
      </form>
    </>
  )
}

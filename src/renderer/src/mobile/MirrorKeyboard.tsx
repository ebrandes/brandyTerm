// The phone keyboard types here, and what changes goes to the field focused on the computer's page. The browser's
// own helpers are off, and in password mode the phone hides the characters.
import { useState } from 'react'
import type { MirrorInput, MirrorKey } from '../../../shared/remote/mirror.ts'
import { typingDiff } from './mirror-gestures.ts'

export function MirrorKeyboard({ text, setText, send }: {
  text: string; setText: (text: string) => void; send: (items: MirrorInput[]) => void
}) {
  const [secret, setSecret] = useState(false)
  const press = (key: MirrorKey): void => {
    // the focus may move to another field: the next one starts empty here too
    if (key === 'Enter' || key === 'Tab') setText('')
    send([{ type: 'key', key }])
  }
  const erase = (): void => {
    setText(Array.from(text).slice(0, -1).join(''))
    send([{ type: 'key', key: 'Backspace' }])
  }
  return (
    <div className="m-keyboard">
      <p className="m-hint">Toque no campo da página e digite aqui.</p>
      <div className="m-field">
        <input
          type={secret ? 'password' : 'text'} value={text} placeholder={secret ? 'Senha' : 'Texto'}
          autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
          aria-label="Digitar na página"
          onChange={e => {
            send(typingDiff(text, e.target.value))
            setText(e.target.value)
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              press('Enter')
            } else if (e.key === 'Backspace' && !text) press('Backspace')
          }}
        />
        <label><input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} /> Senha</label>
      </div>
      <div className="m-keys">
        <button onPointerDown={e => e.preventDefault()} onClick={erase}>⌫</button>
        <button onPointerDown={e => e.preventDefault()} onClick={() => press('Tab')}>Tab</button>
        <button onPointerDown={e => e.preventDefault()} onClick={() => press('Enter')}>Enter</button>
        <button onPointerDown={e => e.preventDefault()} onClick={() => press('Escape')}>Esc</button>
        <button onClick={() => setText('')}>Limpar aqui</button>
      </div>
    </div>
  )
}

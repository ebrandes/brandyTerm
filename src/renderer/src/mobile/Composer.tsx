// The message field: for the coordinator or for one thread.
import { useLayoutEffect, useRef, useState } from 'react'
import { useAction } from './ui.tsx'

export function Composer({ placeholder, disabled, send }: {
  placeholder: string; disabled?: boolean; send: (text: string) => Promise<unknown>
}) {
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()
  const field = useRef<HTMLTextAreaElement>(null)
  // one line until more is typed; chat.css caps the height
  useLayoutEffect(() => {
    const box = field.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
  }, [text])
  const submit = async (): Promise<void> => {
    if (await run(() => send(text.trim()))) setText('')
  }
  return (
    <form className="m-composer" onSubmit={e => { e.preventDefault(); void submit() }}>
      {error && <p className="m-error">{error}</p>}
      <textarea ref={field} rows={1} aria-label={placeholder} value={text} placeholder={placeholder} onChange={e => setText(e.target.value)} />
      <button className="m-btn primary" disabled={disabled || busy || !text.trim()}>Enviar</button>
    </form>
  )
}

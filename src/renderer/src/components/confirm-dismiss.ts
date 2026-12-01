// How a confirmation dialog is dismissed without confirming: Esc, or a press outside it. Pure.

/** Esc anywhere cancels: focus leaves the buttons once the dialog's text is clicked. Returns the cleanup. */
export function bindEscape(target: EventTarget, onCancel: () => void): () => void {
  const key = (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') onCancel() }
  target.addEventListener('keydown', key)
  return () => target.removeEventListener('keydown', key)
}

/** the backdrop's mousedown handler: presses inside the dialog bubble here too and are ignored */
export const onBackdrop = (onCancel: () => void) => (e: { target: unknown; currentTarget: unknown }) => {
  if (e.target === e.currentTarget) onCancel()
}

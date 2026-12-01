// What lets the user answer without having followed the thread: who asks, what for and why.
export function AskWho({ title, objective }: { title?: string; objective?: string }) {
  if (!title) return null
  return (
    <div className="ask-who">
      <strong>Thread “{title}”</strong>
      {objective && <span>Objetivo: {objective}</span>}
    </div>
  )
}

/** one labelled block; nothing when there is nothing to say */
export function AskBlock({ label, text }: { label: string; text?: string }) {
  if (!text) return null
  return (
    <div className="ask-block">
      <span className="ask-block-label">{label}</span>
      <p>{text}</p>
    </div>
  )
}

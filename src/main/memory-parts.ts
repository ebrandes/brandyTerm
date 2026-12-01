/**
 * The project memory by parts. The coordinator gets all of it, the part that rarely changes
 * (cache friendly) apart from the part that changes at every request. A thread gets only
 * what touches its objective, by shared terms: no index, no embeddings.
 */

/** entries kept in "Recente", trimmed whenever the memory is written */
export const RECENT_KEEP = 8

const VOLATILE = ['Pendências', 'Recente']
/** what a thread always gets */
const ALWAYS = ['Projeto', 'Decisões']
/** what a thread gets line by line */
const FILTERED = ['Mapa', 'Pendências']

interface Part {
  /** section name; '' for the text before the first `## ` */
  name: string
  /** the section as written, header included */
  text: string
}

function parts(text: string): Part[] {
  return text
    .split(/^(?=## )/m)
    .filter(Boolean)
    .map((chunk) => ({ name: /^## +(.*)/.exec(chunk)?.[1].trim() ?? '', text: chunk }))
}

const join = (list: Part[]) => list.map((p) => p.text.trim()).filter(Boolean).join('\n\n')
const sectioned = (list: Part[]) => list.some((p) => p.name)

/** Everything but Pendências and Recente, in the file's order. */
export function stableMemory(text: string): string {
  return join(parts(text).filter((p) => !VOLATILE.includes(p.name)))
}

export function volatileMemory(text: string): string {
  return join(parts(text).filter((p) => VOLATILE.includes(p.name)))
}

/** A section's entries: a line at the margin plus the indented ones under it. Comments and blanks are not entries. */
function entries(section: string): string[] {
  const out: string[] = []
  for (const line of section.split('\n').slice(1)) {
    if (!line.trim() || line.startsWith('<!--')) continue
    if (/^\s/.test(line) && out.length) out[out.length - 1] += `\n${line}`
    else out.push(line)
  }
  return out
}

export function trimRecent(text: string, keep = RECENT_KEEP): string {
  return parts(text)
    .map((p) => {
      if (p.name !== 'Recente') return p.text
      const list = entries(p.text)
      if (list.length <= keep) return p.text
      const [header, ...rest] = p.text.split('\n')
      const comments = rest.filter((l) => l.startsWith('<!--'))
      const tail = /\n*$/.exec(p.text)![0]
      return [header, ...comments, ...list.slice(-keep)].join('\n') + tail
    })
    .join('')
}

/** Words too common here to tell one line from another (already without accents and plural "s"). */
const STOPWORDS = new Set(
  (
    'para como quando onde sobre entre depois ante cada pelo pela mais meno este esta esse essa isso aquele ainda tambem ' +
    'todo toda novo nova mesmo outra outro deve pode fazer feito sendo caso apena direto ' +
    'thread main arquivo teste projeto codigo mudanca mudar usuario shared docs corrigir correcao rodar verificar conferir ' +
    'criar ajustar trocar analise resultado pasta app'
  ).split(' ')
)

/** The words that identify a subject: 4+ letters, no accents or plural, plus hyphenated names such as `apply-queue`. */
export function terms(text: string): Set<string> {
  const flat = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const found = [...(flat.match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) ?? []), ...(flat.match(/[a-z0-9]+/g) ?? [])]
  return new Set(
    found
      .map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w))
      .filter((w) => w.length >= 4 && /[a-z]/.test(w) && !STOPWORDS.has(w))
  )
}

/**
 * Projeto and Decisões whole; from Mapa and Pendências only the entries that share a term
 * with the objective; never Recente. A memory without sections cannot be filtered: it goes whole.
 */
export function memoryForThread(text: string, objective: string): string {
  const list = parts(text)
  if (!sectioned(list)) return text.trim()
  const wanted = terms(objective)
  const picked = list.flatMap((p) => {
    if (ALWAYS.includes(p.name)) return [p]
    if (!FILTERED.includes(p.name)) return []
    const lines = entries(p.text).filter((e) => [...terms(e)].some((t) => wanted.has(t)))
    return lines.length ? [{ name: p.name, text: `## ${p.name}\n${lines.join('\n')}` }] : []
  })
  return join(picked)
}

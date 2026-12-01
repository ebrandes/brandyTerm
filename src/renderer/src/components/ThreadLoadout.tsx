import type { Project, Thread } from '../../../shared/types.ts'
import { loadoutFor, type LoadoutItem, type LoadoutSource } from '../../../shared/thread-loadout.ts'
import './thread-loadout.css'

function Group({ title, items }: { title: string; items: LoadoutItem[] }) {
  if (!items.length) return null
  return (
    <div className="loadout-group">
      <span className="loadout-label">{title}</span>
      {items.map((i) => (
        <span key={i.name} className="loadout-item">
          {i.name}
          {i.detail && <small>{i.detail}</small>}
        </span>
      ))}
    </div>
  )
}

/** What the next run of this thread has at hand, and what was expected but stays out. */
export function ThreadLoadout({ source, project, thread }: { source: LoadoutSource; project: Project; thread: Thread }) {
  const l = loadoutFor(source, project, thread)
  if (!l) return null
  const empty = !l.plugins.length && !l.connectors.length
  return (
    <section className="loadout" aria-label="Disponível nesta thread">
      <div className="loadout-head">Disponível nesta thread</div>
      {l.note && <p className="loadout-note">{l.note}</p>}
      {empty && !l.note && <p className="loadout-note">Nenhum plugin, skill ou conector.</p>}
      <Group title="Plugins e skills" items={l.plugins} />
      <Group title="Conectores (MCP)" items={l.connectors} />
      {l.missing.length > 0 && (
        <ul className="loadout-missing">
          {l.missing.map((m) => (
            <li key={m.name}>
              <b>{m.name}</b>: {m.why}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

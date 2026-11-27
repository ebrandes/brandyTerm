// The project's long-running commands and their live output.
import type { Project } from '../../../shared/types.ts'
import { LogView } from './LogView.tsx'
import type { HostLink } from './link.ts'
import { Spinner } from './Status.tsx'
import { useAction } from './ui.tsx'

const LINES = 60

export function Processes({ link, project }: { link: HostLink; project: Project }) {
  const { busy, error, run } = useAction()
  if (!project.processes.length) return <p className="m-hint">Nenhum processo neste projeto.</p>
  const stop = (processId: string, name: string): void => {
    if (!window.confirm(`Parar o processo “${name}” no computador?`)) return
    void run(() => link.request('process:stop', { projectId: project.id, processId }))
  }
  return (
    <div className="m-processes">
      {error && <p className="m-error">{error}</p>}
      {project.processes.map(p => (
        <details key={p.id} className="m-activity">
          <summary>
            {p.state === 'running' && <Spinner />}
            {p.name} · {p.state === 'running' ? 'rodando' : 'encerrado'}
            {p.ports.length > 0 && ` · porta ${p.ports.join(', ')}`}
          </summary>
          <LogView lines={p.log.slice(-LINES)} empty="Sem saída ainda." />
          {p.state === 'running' && (
            <button className="m-btn small danger" disabled={busy} onClick={() => stop(p.id, p.name)}>Parar</button>
          )}
        </details>
      ))}
    </div>
  )
}

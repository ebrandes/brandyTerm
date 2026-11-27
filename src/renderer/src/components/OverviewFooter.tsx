import { ShieldCheck } from 'lucide-react'
import { projectTokens, type ContextUse, type Project } from '../types'
import { contextLabel, formatTokens } from '../health'
import { coordinatorWarn, rotateAt } from '../../../shared/context-limit.ts'
import './overview-footer.css'

export interface FooterProps {
  project: Project
  /** coordinator context, already clamped to its ceiling */
  context: ContextUse | undefined
  hidden: boolean
  /** app setting: new threads start with "permitir tudo" */
  allowAllThreads: boolean
  /** opens the settings window */
  onSettings: () => void
}

export function OverviewFooter({ project, context, hidden, allowAllThreads, onSettings }: FooterProps) {
  const measured = project.coordinator.usage.measured || !!project.archived?.usage.measured || project.threads.some((t) => t.usage.measured)
  return (
    <footer className="overview-footer" id="dock-footer" hidden={hidden}>
      {context && (
        <div
          className="overview-footer-row"
          title={`Contexto do coordenador: sessão atual, limitada a ${formatTokens(context.limit)}. Ele troca de sessão sozinho a cada 20 mensagens ou ao passar de ${formatTokens(rotateAt(context.limit))}, e a memória do projeto carrega o que importa`}
        >
          <span>Contexto</span>
          <strong className={coordinatorWarn(context.used, context.limit) ? 'warn' : undefined}>{contextLabel(context)}</strong>
        </div>
      )}
      {project.allowAll && (
        <button className="overview-footer-allow" onClick={onSettings} title="As threads deste projeto não pedem aprovação de comandos e edições. Mude em Configurações">
          <ShieldCheck size={12} aria-hidden /> Projeto: permitindo tudo
        </button>
      )}
      {allowAllThreads && (
        <button className="overview-footer-allow" onClick={onSettings} title="As threads novas não pedem aprovação de comandos e edições. Mude em Configurações">
          <ShieldCheck size={12} aria-hidden /> Threads novas: permitindo tudo
        </button>
      )}
      <div className="overview-footer-row" title="Tokens gastos no projeto. Soma de tudo que o coordenador e as threads já gastaram neste projeto (entrada nova e saída; leitura de cache não conta)">
        <span>Tokens do projeto{measured ? '' : ' (sem medição)'}</span>
        <strong>{formatTokens(projectTokens(project))}</strong>
      </div>
    </footer>
  )
}
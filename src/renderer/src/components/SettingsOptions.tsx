import type { ReactNode } from 'react'
import type { AppSettings, Project } from '../types'
import { THEMES, themeOf, type ThemeId } from '../../../shared/themes.ts'
import type { SettingsPatch } from '../../../shared/types.ts'
import { api } from '../api'
import { report, showNotice } from '../notice'
import { themeStore, useTheme } from '../theme.ts'
import { platformTexts } from '../settings-labels.ts'
import { SettingsCheck } from './SettingsCheck'
import { clampReservePct } from '../../../shared/memory-admit.ts'

// what the switch really does: listing and the app's file calls, not what a visible project's coordinator can reach
const REMOTE_TIP =
  'Desligado: os computadores pareados não veem este projeto nem abrem arquivos dele pelo app. ' +
  'Se um projeto visível contém esta pasta, o coordenador e os comandos de lá ainda alcançam os arquivos'

const failed = (r: { ok: boolean; error?: string }) => {
  if (!r.ok) showNotice(r.error ?? 'Não deu para concluir a ação.')
}

const save = (patch: SettingsPatch) => void api.setSettings(patch).catch(report)

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h4>{title}</h4>
      {children}
    </section>
  )
}

function ReserveRow({ value }: { value?: number }) {
  return (
    <label className="settings-row">
      <span>
        Reserva de memória (%)
        <small>Quanto da RAM fica livre antes de começar outra thread (5 a 50; nunca menos de 2 GB). Threads além disso esperam na fila.</small>
      </span>
      <input
        type="number"
        min={5}
        max={50}
        step={1}
        defaultValue={clampReservePct(value)}
        key={clampReservePct(value)}
        onBlur={(e) => {
          const n = clampReservePct(e.target.valueAsNumber)
          e.target.value = String(n)
          if (n !== clampReservePct(value)) save({ memoryReservePct: n })
        }}
      />
    </label>
  )
}

function ThemeRow() {
  const theme = useTheme()
  const pick = (id: ThemeId) => {
    themeStore.set(id)
    save({ theme: id })
  }
  return (
    <label className="settings-row">
      <span>Tema</span>
      <select value={theme} onChange={(e) => pick(themeOf(e.target.value).id)}>
        {THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}

interface Props {
  project: Project
  settings?: AppSettings
  /** remote access is on or another machine is paired (showRemoteToggle) */
  showRemote: boolean
}

/** the preferences, one switch each */
export function SettingsOptions({ project, settings, showRemote }: Props) {
  const texts = platformTexts(api.platform)
  return (
    <>
      <Section title="Aparência">
        <ThemeRow />
      </Section>
      <Section title="Threads">
        <SettingsCheck
          label="Threads novas: permitir tudo"
          hint="Em qualquer projeto, as threads novas não pedem aprovação de comandos e edições. As atuais seguem o que você escolher em cada uma."
          checked={!!settings?.allowAllThreads}
          onChange={(on) => save({ allowAllThreads: on })}
        />
      </Section>
      <Section title="Memória">
        <ReserveRow value={settings?.memoryReservePct} />
      </Section>
      <Section title="Sistema">
        <SettingsCheck
          label="Manter acordado enquanto trabalha"
          hint={texts.keepAwake}
          checked={settings?.keepAwake !== false}
          onChange={(on) => save({ keepAwake: on })}
        />
        <SettingsCheck
          label="Notificações"
          hint={texts.notifications}
          checked={settings?.notifications !== false}
          onChange={(on) => save({ notifications: on })}
        />
        <SettingsCheck
          label="Compactar coordenador ocioso"
          hint="Parado por alguns minutos, o contexto dele é compactado sozinho (como o /compact), e a próxima mensagem fica menor e mais barata."
          checked={settings?.idleCompact?.enabled !== false}
          onChange={(on) => save({ idleCompact: { enabled: on } })}
        />
      </Section>
      <Section title="Claude">
        <SettingsCheck
          label="Code Mode"
          hint="O BrandyTerm liga o Code Mode do Claude (CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1). Vale nas próximas execuções. Desligado, o app deixa de adicionar a variável; se você a definiu no seu ambiente, ela continua valendo."
          checked={settings?.codeMode !== false}
          onChange={(on) => save({ codeMode: on })}
        />
        <SettingsCheck
          label="Respostas concisas"
          hint="As threads do Claude respondem curto, sem preâmbulo nem repetição (output style do BrandyTerm; o trabalho de código não muda). Vale nas próximas execuções. Não vale para o coordenador nem para o Codex, e nada é gravado em ~/.claude. Ligado, substitui o output style definido no projeto."
          checked={!!settings?.conciseOutput}
          onChange={(on) => save({ conciseOutput: on })}
        />
        <SettingsCheck
          label="Gerente de threads"
          hint="Quando threads ficam esperando umas às outras, o gerente repassa o que uma já tem para a outra, avisa a thread que esperava outra quando ela termina e junta numa pergunta só o que depende de você. Usa um modelo barato (haiku) só nesses impasses, no máximo 5 vezes por hora por projeto. Tudo o que ele faz aparece no chat do coordenador. Nunca cancela nem abre threads."
          checked={settings?.threadManager !== false}
          onChange={(on) => save({ threadManager: on })}
        />
      </Section>
      {!project.machine?.remote && !project.demo && (
        <Section title={`Projeto atual: ${project.name}`}>
          <SettingsCheck
            label="Permitir tudo neste projeto"
            hint="As threads deste projeto não pedem aprovação: comandos, edições e conectores; o Codex ganha acesso à internet. Mudanças no núcleo do app continuam passando pela fila. Vale só neste computador."
            checked={!!project.allowAll}
            onChange={(on) => void api.setProjectAllowAll({ projectId: project.id, on }).then(failed, report)}
          />
          {showRemote && (
            <SettingsCheck
              label="Disponível remotamente"
              hint={`${REMOTE_TIP}.`}
              checked={!project.remoteHidden}
              onChange={(on) => void api.setRemoteHidden({ projectId: project.id, hidden: !on }).catch(report)}
            />
          )}
        </Section>
      )}
    </>
  )
}

// The actions of a project's context menu (rail). Pure: what each item runs comes in `h`, so node --test covers it.
import { createElement } from 'react'
import { Archive, Copy, Eraser, FolderOpen, Pencil, ShieldCheck, Trash2, type LucideIcon } from 'lucide-react'
import type { Project } from '../../../shared/types.ts'
import { busyReason } from '../../../shared/project-busy.ts'
import { revealLabel } from '../../../shared/project-menu-labels.ts'
import type { MenuItem } from './ProjectContextMenu'

/** an action that needs a confirmation (App owns the dialogs) */
export type ProjectAsk = 'remove' | 'clear'

export interface ProjectMenuHandlers {
  rename(): void
  ask(kind: ProjectAsk): void
  archive(): void
  allowAll(on: boolean): void
  reveal(): void
  copy(): void
  /** process.platform of this machine, which names the "show the folder" item */
  platform: string | undefined
}

const icon = (I: LucideIcon) => createElement(I, { size: 14 })

/** Rename, Archive, Allow all, Clear context, Show folder, Copy path, Remove: each off with its reason when it cannot run. */
export function projectMenuItems(p: Project, h: ProjectMenuHandlers): MenuItem[] {
  const busy = busyReason(p)
  const remote = !!p.machine?.remote
  const where = p.machine?.name ?? 'outra máquina'
  const noPath = !p.path ? 'Este projeto não tem pasta.' : null
  const demo = p.demo ? 'Projeto de demonstração.' : null
  return [
    { id: 'rename', label: 'Renomear', icon: icon(Pencil), run: h.rename },
    { id: 'archive', label: 'Arquivar', icon: icon(Archive), run: h.archive },
    {
      id: 'allow-all', label: p.allowAll ? 'Voltar a pedir aprovação' : 'Permitir tudo neste projeto', icon: icon(ShieldCheck),
      disabled: demo ?? (remote ? `Só dá para mudar em ${where}.` : null),
      run: () => h.allowAll(!p.allowAll)
    },
    {
      id: 'clear', label: 'Limpar contexto do coordenador', icon: icon(Eraser), separated: true,
      disabled: demo ?? busy, run: () => h.ask('clear')
    },
    {
      id: 'reveal', label: revealLabel(h.platform), icon: icon(FolderOpen),
      disabled: noPath ?? (remote ? `A pasta está em ${where}.` : null), run: h.reveal
    },
    { id: 'copy', label: 'Copiar caminho', icon: icon(Copy), disabled: noPath, run: h.copy },
    {
      id: 'remove', label: 'Remover do BrandyTerm', icon: icon(Trash2), danger: true, separated: true,
      disabled: busy, run: () => h.ask('remove')
    }
  ]
}

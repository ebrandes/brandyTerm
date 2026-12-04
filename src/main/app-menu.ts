import type { MenuItemConstructorOptions as Item } from 'electron'
import { SECTIONS } from '../shared/drawer-sections.ts'
import type { MenuCommand } from '../shared/menu-command.ts'

interface Opts {
  mac: boolean
  dev: boolean
  send(c: MenuCommand): void
}

const SEP: Item = { type: 'separator' }

/** The native application menu. Accelerators live here only: the renderer listens to `menu:command`. */
export function menuTemplate({ mac, dev, send }: Opts): Item[] {
  const settings: Item = { label: 'Configurações…', accelerator: 'CmdOrCtrl+,', click: () => send({ settings: true }) }
  const app: Item[] = mac
    ? [{
        label: 'BrandyTerm',
        submenu: [{ role: 'about' }, SEP, settings, SEP, { role: 'services' }, SEP, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, SEP, { role: 'quit' }]
      }]
    : []
  const file: Item = {
    label: 'Arquivo',
    submenu: [
      { label: 'Abrir pasta…', accelerator: 'CmdOrCtrl+O', click: () => send({ openFolder: true }) },
      { label: 'Chat geral', click: () => send({ general: true }) },
      ...(mac ? [] : [SEP, settings, SEP, { role: 'quit' } as Item])
    ]
  }
  const edit: Item = {
    label: 'Editar',
    submenu: [
      { role: 'undo' }, { role: 'redo' }, SEP,
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' }
    ]
  }
  const view: Item = {
    label: 'Ver',
    submenu: [
      ...SECTIONS.map((s): Item => ({ label: s.label, accelerator: s.accel, click: () => send({ open: s.id }) })),
      SEP,
      // outside macOS Ctrl+B belongs to the terminal (tmux, readline): shown here, handled by the renderer
      { label: 'Mostrar/ocultar menu', accelerator: 'CmdOrCtrl+B', registerAccelerator: mac, click: () => send({ toggle: true }) },
      SEP,
      ...(dev ? [{ role: 'reload' } as Item, { role: 'toggleDevTools' } as Item, SEP] : []),
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, SEP,
      { role: 'togglefullscreen' }
    ]
  }
  const win: Item = { label: 'Janela', submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(mac ? [{ role: 'front' } as Item] : [])] }
  return [...app, file, edit, view, win]
}

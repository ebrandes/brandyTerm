// What the 64 px rail lists: a marker per machine (only once there is more than one) and a button per project. No DOM/Electron.
import type { Project } from '../../shared/types.ts'
import { groupTitle, offlineLabel, showGroups, type MachineGroup } from './machine-groups.ts'

export type RailItem =
  | { kind: 'project'; project: Project; tip: string }
  | { kind: 'machine'; id: string; tip: string }

/** Machine marker tooltip: its title, plus the same "offline desde HH:MM" the group header shows when it is down. */
const machineTip = (g: MachineGroup): string => (g.online ? groupTitle(g) : `${groupTitle(g)} — ${offlineLabel(g.since)}`)

/** Archived projects stay out of the rail, except the one being looked at (`revealedId`). */
export function railItems(groups: MachineGroup[], revealedId?: string): RailItem[] {
  const grouped = showGroups(groups)
  const items: RailItem[] = []
  for (const g of groups) {
    if (grouped) items.push({ kind: 'machine', id: g.id, tip: machineTip(g) })
    for (const p of g.projects) {
      if (p.archivedAt && p.id !== revealedId) continue
      const tip = `${p.name}${grouped ? ` · ${g.name}` : ''}${p.demo ? ' · demo' : ''}`
      items.push({ kind: 'project', project: p, tip })
    }
  }
  return items
}

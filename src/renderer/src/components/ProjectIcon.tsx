import {
  Anchor, Bird, BookOpen, Camera, Cat, Cloud, Coffee, Compass, Crown, Feather, Fish, Flame,
  Gem, Globe, Heart, Leaf, Moon, Mountain, Music, Palette, Puzzle, Rocket, Star, Zap, type LucideIcon
} from 'lucide-react'
import type { ProjectIconName, TileLook } from '../project-look.ts'
import { useTileLook, type IconProject } from '../useTileLook'
import './project-icon.css'

export const ICONS: Record<ProjectIconName, LucideIcon> = {
  anchor: Anchor, bird: Bird, book: BookOpen, camera: Camera, cat: Cat, cloud: Cloud, coffee: Coffee, compass: Compass,
  crown: Crown, feather: Feather, fish: Fish, flame: Flame, gem: Gem, globe: Globe, heart: Heart, leaf: Leaf,
  moon: Moon, mountain: Mountain, music: Music, palette: Palette, puzzle: Puzzle, rocket: Rocket, star: Star, zap: Zap
}

/** what goes inside a tile: the picture, a list icon or the initials, in the project's color */
export function TileGlyph({ look, url, size = 15 }: { look: TileLook; url: string | null; size?: number }) {
  const color = `var(--proj-${look.color})`
  if (look.kind === 'image' && url) {
    const side = Math.round(size * 1.26)
    // an <img> of a data URL: an SVG's scripts never run here
    return <img className="project-icon-img" src={url} alt="" draggable={false} width={side} height={side} aria-hidden />
  }
  // an unknown icon name (a corrupt state) shows '?' instead of breaking the rail
  const Icon = look.kind === 'icon' ? ICONS[look.icon] : undefined
  if (Icon) return <Icon size={size} className="project-icon" style={{ color }} aria-hidden />
  const text = look.kind === 'initials' ? look.text : '?'
  return (
    <span className="project-initials" style={{ color, fontSize: Math.round(size * 0.74) }} aria-hidden>
      {text}
    </span>
  )
}

/** the project's icon: the owner's choice, else its folder's logo, else its initials */
export function ProjectIcon({ project, size = 15 }: { project: IconProject; size?: number }) {
  const { look, url } = useTileLook(project)
  return <TileGlyph look={look} url={url} size={size} />
}

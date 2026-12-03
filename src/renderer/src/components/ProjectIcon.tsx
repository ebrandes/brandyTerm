import {
  Anchor, Bird, BookOpen, Camera, Cat, Cloud, Coffee, Compass, Crown, Feather, Fish, Flame,
  Gem, Globe, Heart, Leaf, Moon, Mountain, Music, Palette, Puzzle, Rocket, Star, Zap, type LucideIcon
} from 'lucide-react'
import { projectLook, type ProjectIconName } from '../project-look.ts'

const ICONS: Record<ProjectIconName, LucideIcon> = {
  anchor: Anchor, bird: Bird, book: BookOpen, camera: Camera, cat: Cat, cloud: Cloud, coffee: Coffee, compass: Compass,
  crown: Crown, feather: Feather, fish: Fish, flame: Flame, gem: Gem, globe: Globe, heart: Heart, leaf: Leaf,
  moon: Moon, mountain: Mountain, music: Music, palette: Palette, puzzle: Puzzle, rocket: Rocket, star: Star, zap: Zap
}

/** the project's own icon and color, derived from its id */
export function ProjectIcon({ id, size = 15 }: { id: string; size?: number }) {
  const look = projectLook(id)
  const Icon = ICONS[look.icon]
  return <Icon size={size} className="project-icon" style={{ color: `var(--proj-${look.color})` }} aria-hidden />
}

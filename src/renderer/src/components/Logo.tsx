import { themeOf } from '../../../shared/themes.ts'
import { useTheme } from '../theme.ts'
import logo from '../assets/logo.png'
import logoDark from '../assets/logo-dark.png'

export function Logo({ className }: { className: string }) {
  const { light } = themeOf(useTheme())
  return <img className={className} src={light ? logoDark : logo} alt="BrandyTerm" draggable={false} />
}

// Contraste WCAG. Usado só pelos testes dos temas.
export type Rgb = [number, number, number]

export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb

/** Cor com a opacidade dada, pintada sobre um fundo opaco. */
export const over = (top: Rgb, alpha: number, bottom: Rgb): Rgb =>
  bottom.map((v, i) => top[i]! * alpha + v * (1 - alpha)) as Rgb

const channel = (v: number): number => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
export const luminance = (color: Rgb): number => {
  const [r, g, b] = color.map((v) => channel(v / 255))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

export const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

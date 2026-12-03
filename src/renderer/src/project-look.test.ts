import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { THEMES } from '../../shared/themes.ts'
import { PROJECT_COLORS, PROJECT_ICONS, projectLook } from './project-look.ts'
import { contrast, rgb } from './themes/color-math.ts'
import { readThemeCss } from './themes/read-theme-css.ts'

const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
const key = (id: string) => {
  const look = projectLook(id)
  return `${look.icon} ${look.color}`
}

test('a mesma entrada dá sempre o mesmo ícone e cor', () => {
  for (let i = 0; i < 50; i++) assert.deepEqual(projectLook(uuid(i)), projectLook(uuid(i)))
  // fixed values: changing the hash or the lists would reshuffle everyone's projects
  assert.deepEqual(projectLook('BrandyTerm'), { icon: 'fish', color: 1 })
})

test('há variação entre projetos', () => {
  const looks = Array.from({ length: 200 }, (_, i) => projectLook(uuid(i)))
  assert.equal(new Set(looks.map((l) => l.icon)).size, PROJECT_ICONS.length)
  assert.equal(new Set(looks.map((l) => l.color)).size, PROJECT_COLORS)
})

test('nomes ou ids quase iguais saem diferentes', () => {
  for (const list of [
    ['Loja Aurora', 'Loja Aurora API', 'Loja Aurora Admin'],
    ['Atlas Notas', 'Atlas Mapas'],
    [uuid(1), uuid(2), uuid(3), uuid(4), uuid(5), uuid(6), uuid(7), uuid(8)]
  ]) assert.equal(new Set(list.map(key)).size, list.length, list.join(', '))
})

test('a paleta é legível em todos os temas', () => {
  const themes = readThemeCss()
  const css = readFileSync(new URL('./themes/project-colors.css', import.meta.url), 'utf8')
  const blocks = [...css.matchAll(/(:root[^{]*)\{([^}]*)\}/g)]
  const palette = (light: boolean) => {
    const block = blocks.find(([, selector]) => selector!.includes("'claro'") === light)!
    return [...block[2]!.matchAll(/--proj-(\d+):\s*(#[0-9a-f]{6})/g)].map((m) => m[2]!)
  }
  for (const t of THEMES) {
    const colors = palette(t.light)
    assert.equal(colors.length, PROJECT_COLORS, t.id)
    if (t.light) assert.ok(blocks.some(([, selector]) => selector!.includes(`'${t.id}'`)), t.id)
    for (const bg of ['side', 'card']) for (const color of colors) {
      const ratio = contrast(rgb(color), rgb(themes[t.id].get(`--${bg}`)!))
      assert.ok(ratio >= 3, `${t.id} ${color} sobre --${bg}: ${ratio.toFixed(2)}`)
    }
  }
})

// What runs inside the page, in an isolated world: the page's own scripts can't see or replace it.
// The element numbers live in that world, so a navigation drops them. Plain JS in strings.
import type { WebContents } from 'electron'
import { within } from './agent-wait.ts'

const WORLD = 997

const HELPERS = `
const CLICKABLE = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[contenteditable=""],[contenteditable=true],[onclick]'
const refs = globalThis.__brandyRefs || (globalThis.__brandyRefs = { list: [] })
const deep = (root, selector, out = []) => {
  for (const el of root.querySelectorAll('*')) {
    if (el.matches(selector)) out.push(el)
    if (el.shadowRoot) deep(el.shadowRoot, selector, out)
  }
  return out
}
const visible = (el) => {
  const r = el.getBoundingClientRect()
  if (r.width < 1 || r.height < 1) return false
  const s = getComputedStyle(el)
  return s.visibility !== 'hidden' && s.display !== 'none'
}
const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim()
const nameOf = (el) => clean(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) ||
  (el.tagName === 'INPUT' && /^(button|submit|reset)$/.test(el.type) ? el.value : '') || el.innerText ||
  el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') ||
  (el.querySelector('img[alt]') || {}).alt || el.getAttribute('name')).slice(0, 120)
const scopeOf = (selector) => {
  if (!selector) return document.body || document.documentElement
  const el = document.querySelector(selector)
  if (!el) throw new Error('Nenhum elemento para o seletor ' + selector)
  return el
}
const find = ({ ref, selector, text }) => {
  if (typeof ref === 'number') {
    const el = refs.list[ref - 1]
    if (!el || !el.isConnected) throw new Error('Elemento ' + ref + ' não existe mais: leia os elementos de novo.')
    return el
  }
  if (selector) {
    const all = deep(document, selector)
    const el = all.find(visible) || all[0]
    if (!el) throw new Error('Nenhum elemento para o seletor ' + selector)
    return el
  }
  if (text) {
    const want = clean(text).toLowerCase()
    const named = deep(document, CLICKABLE).filter(visible).map((el) => [el, nameOf(el).toLowerCase()])
    let hit = named.find(([, n]) => n === want) || named.find(([, n]) => n.includes(want))
    if (!hit) {
      const any = deep(document, '*').filter((el) => visible(el) && clean(el.innerText).toLowerCase() === want).pop()
      if (any) hit = [any]
    }
    if (!hit) throw new Error('Nenhum elemento visível com o texto "' + text + '"')
    return hit[0]
  }
  throw new Error('Informe ref, selector ou text.')
}
`

const SCRIPTS = {
  text: `const el = scopeOf(a.selector); const text = (el.innerText || el.textContent || '').replace(/\\n{3,}/g, '\\n\\n').trim()
return { text: text.slice(0, a.max), total: text.length }`,
  elements: `const scope = scopeOf(a.selector)
refs.list = deep(scope, CLICKABLE).filter(visible)
const lines = []
let size = 0
for (const [i, el] of refs.list.entries()) {
  const tag = el.tagName.toLowerCase()
  const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'input' ? 'input:' + el.type : tag)
  let line = '[' + (i + 1) + '] ' + role + ' "' + nameOf(el) + '"'
  if (tag === 'a') line += ' -> ' + String(el.href).slice(0, 200)
  // a password or a hidden field never leaves the page
  if ((tag === 'textarea' || tag === 'select' || (tag === 'input' && /^(text|search|email|number|url|tel|date)$/.test(el.type))) && el.value) line += ' = "' + clean(el.value).slice(0, 80) + '"'
  if (el.checked) line += ' (marcado)'
  if (el.disabled) line += ' (desativado)'
  size += line.length + 1
  if (size > a.max) break
  lines.push(line)
}
return { elements: lines.join('\\n'), shown: lines.length, total: refs.list.length }`,
  /** brings the element into view and says where its middle is */
  point: `const el = find(a); el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
const r = el.getBoundingClientRect()
if (r.width < 1 || r.height < 1) throw new Error('O elemento não está visível.')
return { x: r.left + r.width / 2, y: r.top + r.height / 2, name: nameOf(el) }`,
  focus: `const el = a.ref !== undefined || a.selector ? find(a) : document.activeElement
if (!el || el === document.body) throw new Error('Nenhum campo em foco: informe ref ou selector.')
el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.focus()
if (a.clear) {
  if (typeof el.select === 'function') el.select()
  else if (el.isContentEditable) getSelection().selectAllChildren(el)
}
return true`,
  scroll: `if (typeof a.ref === 'number') find(a).scrollIntoView({ block: 'center', behavior: 'instant' })
else {
  const root = document.scrollingElement || document.documentElement
  // apps like dashboards scroll an inner box, not the document
  let box = root
  if (root.scrollHeight <= root.clientHeight + 1) {
    const inner = deep(document, '*').filter((el) => el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
    inner.sort((x, y) => y.clientWidth * y.clientHeight - x.clientWidth * x.clientHeight)
    if (inner[0]) box = inner[0]
  }
  if (a.to === 'top') box.scrollTop = 0
  else if (a.to === 'bottom') box.scrollTop = box.scrollHeight
  else box.scrollTop += typeof a.dy === 'number' ? a.dy : Math.round(innerHeight * 0.85)
  return { scrollY: Math.round(box.scrollTop), height: box.scrollHeight }
}
return { scrollY: Math.round(scrollY), height: document.documentElement.scrollHeight }`,
  has: `if (a.selector) return deep(document, a.selector).some(visible)
return ((document.body && document.body.innerText) || '').toLowerCase().includes(String(a.text).toLowerCase())`
}

export type PageScript = keyof typeof SCRIPTS

/** runs one of the scripts with its arguments as data; a throw inside the page comes back as an Error */
export async function inPage<T>(wc: WebContents, name: PageScript, args: object, signal: AbortSignal, ms = 15_000): Promise<T> {
  const code = `(() => { try { ${HELPERS}\nconst a = ${JSON.stringify(args)}\nreturn { ok: (() => { ${SCRIPTS[name]} })() } } catch (e) { return { error: String((e && e.message) || e) } } })()`
  const out = (await within(wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]), ms, signal)) as { ok?: T; error?: string }
  if (out.error !== undefined) throw new Error(out.error)
  return out.ok as T
}

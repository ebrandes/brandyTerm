// Remark plugin: file paths written in prose become link nodes (url empty, path in data-path),
// which the renderer shows as links only when the file exists.
import { splitPlainPaths } from './path-detect.ts'

type MdNode = { type: string; value?: string; url?: string; data?: unknown; children?: MdNode[] }

const SKIP = new Set(['link', 'linkReference'])

function split(node: MdNode): MdNode[] {
  const pieces = splitPlainPaths(node.value ?? '')
  if (!pieces) return [node]
  return pieces.map((piece) =>
    typeof piece === 'string'
      ? { type: 'text', value: piece }
      : { type: 'link', url: '', data: { hProperties: { 'data-path': piece.path } }, children: [{ type: 'text', value: piece.raw }] }
  )
}

function walk(node: MdNode): void {
  if (!node.children || SKIP.has(node.type)) return
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text') return split(child)
    walk(child)
    return [child]
  })
}

export default function remarkPathLinks() {
  return (tree: MdNode): void => walk(tree)
}

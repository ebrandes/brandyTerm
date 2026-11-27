// Command and terminal output: monospace with the program's own colors, in the theme's palette. Long lines
// scroll sideways instead of breaking, and the end is followed while it grows.
import { ansiLines, type AnsiSpan } from '../../../shared/ansi.ts'
import { useFollow } from './use-follow.ts'

const classOf = (s: AnsiSpan): string =>
  [
    s.bg === undefined ? '' : `ansi-bg-${s.bg}`,
    s.fg === undefined ? '' : `ansi-fg-${s.fg}`,
    s.bold ? 'ansi-bold' : '',
    s.dim ? 'ansi-dim' : '',
    s.italic ? 'ansi-italic' : '',
    s.underline ? 'ansi-underline' : ''
  ].filter(Boolean).join(' ')

export function LogView({ lines, empty = '' }: { lines: string[]; empty?: string }) {
  const { ref, onScroll } = useFollow<HTMLPreElement>()
  const rows = ansiLines(lines)
  return (
    <pre className="m-log" ref={ref} onScroll={onScroll}>
      {rows.length === 0
        ? empty
        : rows.map((spans, i) => (
          <span key={i}>
            {spans.map((span, j) => {
              const name = classOf(span)
              return name ? <span key={j} className={name}>{span.text}</span> : span.text
            })}
            {'\n'}
          </span>
        ))}
    </pre>
  )
}

// The media a run shows through its stream: paths it names and images its tools return.
import { mediaKindOf, mediaMentions } from '../../shared/media-kinds.ts'
import type { AgentEvent } from './types.ts'

type Emit = (e: AgentEvent) => void

function named(paths: string[], from: 'text' | 'tool', emit: Emit): void {
  if (paths.length) emit({ kind: 'media', paths: [...new Set(paths)].slice(0, 20), from })
}

/** text and images of a tool result's content (a string, or Anthropic / MCP blocks) */
function contentOf(content: unknown): { text: string; images: { mime: string; data: string }[] } {
  if (typeof content === 'string') return { text: content, images: [] }
  const blocks: any[] = Array.isArray(content) ? content : []
  const images = blocks
    .filter((b) => b?.type === 'image')
    .map((b) => ({ mime: String(b.source?.media_type ?? b.mimeType ?? ''), data: b.source?.data ?? b.data }))
    .filter((b) => typeof b.data === 'string' && b.mime)
  const text = blocks.map((b) => (b?.type === 'text' && typeof b.text === 'string' ? b.text : '')).join('\n')
  return { text, images }
}

/** Claude's stream: what a call names is only looked at with its result, when the file exists. */
export function mediaEvents(emit: Emit) {
  const calls = new Map<string, { paths: string[]; opened: boolean }>()
  return {
    use(b: any): void {
      const opened = b.name === 'Read' && typeof b.input?.file_path === 'string' && !!mediaKindOf(b.input.file_path)
      const paths: string[] = opened ? [b.input.file_path] : typeof b.input?.command === 'string' ? mediaMentions(b.input.command) : []
      if (b.id && paths.length) calls.set(String(b.id), { paths, opened })
    },
    said(text: string, subagent: boolean): void {
      named(mediaMentions(text), subagent ? 'tool' : 'text', emit)
    },
    result(b: any): void {
      const call = calls.get(String(b.tool_use_id))
      calls.delete(String(b.tool_use_id))
      const { text, images } = contentOf(b.content)
      named([...(call?.paths ?? []), ...mediaMentions(text)], 'tool', emit)
      // an image the agent only opened is a file it already has: no copy of it
      if (!call?.opened) for (const image of images) emit({ kind: 'image', ...image })
    }
  }
}

/** A finished item of `codex exec --json`. */
export function codexMedia(it: any, emit: Emit): void {
  if (it.type === 'agent_message') named(mediaMentions(String(it.text ?? '')), 'text', emit)
  else if (it.type === 'command_execution')
    named([...mediaMentions(String(it.command ?? '')), ...mediaMentions(String(it.aggregated_output ?? ''))], 'tool', emit)
  else if (it.type === 'mcp_tool_call') {
    const { text, images } = contentOf(it.result?.content)
    named(mediaMentions(text), 'tool', emit)
    for (const image of images) emit({ kind: 'image', ...image })
  }
}

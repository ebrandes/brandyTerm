import type { AgentEvent } from './types.ts'

/**
 * Reads `agy --output-format stream-json`. Usage: each model call reports its own on the step, and
 * `result.usage` is the whole conversation's, so the turn is the sum of the steps. input_tokens
 * leaves cache reads out and thinking is already inside output. Subagent tokens are not reported.
 */

type Done = Extract<AgentEvent, { kind: 'done' }>

const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])

export function createAgyParser(emit: (e: AgentEvent) => void) {
  const spent = { input: 0, output: 0, cached: 0 }
  let counted = false
  let finished = false
  let text = ''
  let textStep: number | undefined

  const add = (u: any) => {
    counted = true
    spent.input += u.input_tokens ?? 0
    spent.output += u.output_tokens ?? 0
    spent.cached += u.cache_read_tokens ?? 0
  }

  const finish = (e: Omit<Done, 'kind'>) => {
    if (finished) return
    finished = true
    if (counted) emit({ kind: 'usage', ...spent })
    emit({ kind: 'done', ...e })
  }

  function step(s: any): void {
    emit({ kind: 'alive' })
    if (s.step_type === 'agent_response') {
      if (s.text_delta) {
        if (text && textStep !== s.step_index) text += '\n\n'
        textStep = s.step_index
        text += s.text_delta
      }
      if (s.usage) {
        add(s.usage)
        emit({ kind: 'context', used: (s.usage.input_tokens ?? 0) + (s.usage.cache_read_tokens ?? 0) })
      }
      return
    }
    const name = s.tool_info?.name ?? s.tool_name ?? ''
    const call = s.step_type === 'tool' || s.step_type === 'subagent'
    const id = s.step_index === undefined ? undefined : `agy:${s.step_index}`
    if (call && (s.state === 'DONE' || s.state === 'ERROR')) emit({ kind: 'tool-end', id })
    if (s.step_type === 'tool' && s.state === 'ACTIVE') {
      const p = s.tool_info?.parameters ?? {}
      emit({ kind: 'activity', text: `${name} ${String(p.Path ?? p.CommandLine ?? '')}`.trim().slice(0, 140), id })
    } else if (s.step_type === 'tool' && s.state === 'ERROR') {
      emit({ kind: 'activity', text: `${name}: recusado ou com erro` })
    } else if (s.step_type === 'subagent' && s.state === 'ACTIVE') {
      const roles = list(s.subagent_info?.subagents).map((a: any) => a?.role || a?.type_name).join(', ')
      emit({ kind: 'activity', text: `subagente ${roles}`.trim().slice(0, 140), id })
    }
  }

  function result(r: any): void {
    if (!counted && r.usage) add(r.usage)
    const answer = String(r.response || text).trim()
    if (r.status !== 'SUCCESS') return finish({ ok: false, text: answer, error: String(r.error || `agy: ${r.status}`).slice(0, 600) })
    const denied: string[] = [...new Set<string>(list(r.denied_actions).map((d: any) => String(d?.display_name || d?.action)))]
    if (denied.length) {
      // a refusal under headless "ask" ends the turn with an empty response and exit code 0
      const what = `ação negada (${denied.join(', ')}): Antigravity só lê arquivos do projeto`
      emit({ kind: 'activity', text: what })
      return finish({ ok: true, text: [answer, `PENDENTE: ${what}`].filter(Boolean).join('\n\n') })
    }
    if (!answer) return finish({ ok: false, text: '', error: 'Antigravity não respondeu (cota esgotada?)' })
    finish({ ok: true, text: answer })
  }

  return {
    line(raw: string): void {
      if (finished) return
      let ev: any
      try {
        ev = JSON.parse(raw)
      } catch {
        return
      }
      if (ev?.event === 'init' && ev.conversation_id) emit({ kind: 'session', sessionId: ev.conversation_id })
      else if (ev?.event === 'step_update' && ev.step_update) step(ev.step_update)
      else if (ev?.event === 'result' && ev.result) result(ev.result)
    },
    end(x: { code: number | null; stderr: string; cancelled: boolean }): void {
      const marked = x.stderr.split('\n').find((l) => l.includes('AGY_ERROR:'))?.trim()
      const error = x.cancelled ? 'cancelado' : marked || x.stderr.trim().slice(-600) || `agy saiu com código ${x.code}`
      finish({ ok: false, text: text.trim(), error })
    }
  }
}

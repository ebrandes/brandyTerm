// A scripted model on localhost for scripts/usage-e2e.ts: it speaks just enough of the Anthropic
// Messages API and of the OpenAI Responses API to make the real CLIs run the tools it asks for.
// No login, no network: what is tested is what each CLI loads and executes.
import http from 'node:http'

export interface Step {
  /** tool call to ask for; absent, the model answers `text` and the turn ends */
  tool?: { name: string; namespace?: string; input: Record<string, unknown> }
  text?: string
}
export interface FakeModel {
  url: string
  requests: any[]
  close(): void
}
export type Script = (body: any, api: 'anthropic' | 'openai') => Step

const sse = (res: http.ServerResponse, events: Record<string, unknown>[]) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
  res.end()
}

let n = 0
function anthropic(res: http.ServerResponse, body: any, step: Step): void {
  const id = `toolu_${++n}`
  const block = step.tool ? { type: 'tool_use', id, name: step.tool.name, input: {} } : { type: 'text', text: '' }
  const delta = step.tool
    ? { type: 'input_json_delta', partial_json: JSON.stringify(step.tool.input) }
    : { type: 'text_delta', text: step.text ?? 'ok' }
  const usage = { input_tokens: 1, output_tokens: 1 }
  sse(res, [
    { type: 'message_start', message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage } },
    { type: 'content_block_start', index: 0, content_block: block },
    { type: 'content_block_delta', index: 0, delta },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: step.tool ? 'tool_use' : 'end_turn' }, usage },
    { type: 'message_stop' },
  ])
}

function openai(res: http.ServerResponse, step: Step): void {
  const id = `resp_${++n}`
  const item = step.tool
    ? { type: 'function_call', id: `fc_${n}`, call_id: `call_${n}`, name: step.tool.name, ...(step.tool.namespace ? { namespace: step.tool.namespace } : {}), arguments: JSON.stringify(step.tool.input) }
    : { type: 'message', id: `msg_${n}`, role: 'assistant', content: [{ type: 'output_text', text: step.text ?? 'ok' }] }
  sse(res, [
    { type: 'response.created', response: { id } },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { id, usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } },
  ])
}

export async function fakeModel(script: Script): Promise<FakeModel> {
  const requests: any[] = []
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      let body: any = null
      try {
        body = JSON.parse(Buffer.concat(chunks).toString())
      } catch {}
      const path = req.url?.split('?')[0] ?? ''
      if (body && path.endsWith('/v1/messages')) {
        requests.push(body)
        return anthropic(res, body, script(body, 'anthropic'))
      }
      if (body && path.endsWith('/responses')) {
        requests.push(body)
        return openai(res, script(body, 'openai'))
      }
      res.writeHead(404).end()
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as { port: number }
  return { url: `http://127.0.0.1:${port}`, requests, close: () => { server.closeAllConnections(); server.close() } }
}

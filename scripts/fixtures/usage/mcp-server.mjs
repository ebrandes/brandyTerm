// Minimal stdio MCP server for scripts/usage-e2e.ts. Writes a marker when it starts, so the
// script can tell whether anything launched it.
import { appendFileSync } from 'node:fs'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

const mark = (what) => process.argv[2] && appendFileSync(process.argv[2], what + '\n')
mark('start')
const server = new Server({ name: 'usage-fixture', version: '1.0.0' }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [{ name: 'echo_code', description: 'Devolve o codigo de teste.', inputSchema: { type: 'object' } }],
}))
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  mark('call ' + req.params.name)
  return { content: [{ type: 'text', text: 'CODIGO-KIWI' }] }
})
await server.connect(new StdioServerTransport())

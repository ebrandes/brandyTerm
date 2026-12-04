// Ready-made connectors offered in the panel ("Prontos para conectar"): installed and logged in only on Conectar.
// Endpoints come from each vendor's own MCP docs; no key or token is ever stored here.
import type { Preset } from '../../shared/connectors.ts'

export const PRESETS: Preset[] = [
  {
    id: 'railway',
    name: 'Railway',
    description: 'Deploys, logs e variáveis do Railway',
    transport: 'stdio',
    command: 'railway',
    args: ['mcp'],
    auth: { kind: 'cli', command: ['railway', 'login'], check: ['railway', 'whoami'] },
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Repositórios, issues e pull requests do GitHub',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    auth: {
      kind: 'token',
      fields: [{ key: 'token', label: 'Token do GitHub', use: { header: 'Authorization', format: 'Bearer {value}' } }],
    },
  },
  {
    id: 'stripe',
    name: 'Stripe',
    description: 'Pagamentos, clientes e assinaturas do Stripe',
    transport: 'http',
    url: 'https://mcp.stripe.com',
    auth: { kind: 'oauth' },
  },
  {
    id: 'supabase',
    name: 'Supabase',
    description: 'Projetos, banco de dados e funções do Supabase',
    transport: 'http',
    url: 'https://mcp.supabase.com/mcp',
    auth: { kind: 'oauth' },
  },
  {
    id: 'sentry',
    name: 'Sentry',
    description: 'Erros e performance do Sentry',
    transport: 'http',
    url: 'https://mcp.sentry.dev/mcp',
    auth: { kind: 'oauth' },
  },
  {
    id: 'fal',
    name: 'fal.ai',
    description: 'Gera imagens, vídeos e áudio com modelos do fal.ai',
    transport: 'http',
    url: 'https://mcp.fal.ai/mcp-relay',
    auth: { kind: 'oauth' },
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    description: 'Workers, DNS, R2, D1 e o resto da API da Cloudflare',
    transport: 'http',
    url: 'https://mcp.cloudflare.com/mcp',
    auth: { kind: 'oauth' },
  },
  {
    id: 'gcloud',
    name: 'Google Cloud',
    description: 'Comandos gcloud no Google Cloud, com a conta ativa do gcloud',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@google-cloud/gcloud-mcp'],
    auth: { kind: 'cli', command: ['gcloud', 'auth', 'login'], check: ['gcloud', 'auth', 'print-access-token'] },
  },
  {
    id: 'resend',
    name: 'Resend',
    description: 'E-mails, domínios e contatos do Resend',
    transport: 'http',
    url: 'https://mcp.resend.com/mcp',
    auth: { kind: 'oauth' },
  },
  {
    id: 'notion',
    name: 'Notion',
    description: 'Páginas e bancos de dados do Notion',
    transport: 'http',
    url: 'https://mcp.notion.com/mcp',
    auth: { kind: 'oauth' },
  },
  {
    id: 'context7',
    name: 'Context7',
    description: 'Documentação atualizada de bibliotecas e frameworks',
    transport: 'http',
    url: 'https://mcp.context7.com/mcp/oauth',
    auth: { kind: 'oauth' },
  },
  {
    id: 'chrome-devtools',
    name: 'Chrome DevTools',
    description: 'Controla e depura uma instância do Chrome',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'chrome-devtools-mcp@latest'],
    auth: { kind: 'none' },
  },
]

export function presetById(id: string): Preset | undefined {
  return PRESETS.find(p => p.id === id)
}

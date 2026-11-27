# Acesso remoto pelo celular — Implementation Plan

**Goal:** acompanhar e controlar o BrandyTerm pelo navegador do celular, com o navegador interno espelhado.

**Architecture:** reaproveita o acesso remoto entre computadores (HostServer, pareamento de uso único, chave por dispositivo, canal cifrado, autorização por canal). O HostServer passa a servir a página estática `mobile.html`; o celular fala o mesmo protocolo pelo WebSocket. O navegador é espelhado por CDP sobre a mesma WebContents que o agente usa.

**Tech Stack:** Electron, React, ws, @noble, CDP, qrcode-generator.

**Spec:** objetivo da thread (requisitos 1–5).

## Global Constraints
- Arquivos de código com no máximo 400 linhas; engine.ts e shared/types.ts não crescem.
- Desligado por padrão; nada sem autenticação além dos arquivos estáticos.
- Nunca registrar o argumento de `browser:mirror-input` (senhas) nem os quadros.
- Celular aprova (`allow`/`deny`), nunca "permitir tudo".
- Projetos que alcançam `~/notas/Vivo` não saem da máquina.
- Alcance desta entrega: só rede local.

## Review Focus
- Revogar dispositivo com espelho aberto: o screencast para e a página cai.
- Soltar o dono 'mirror' do depurador não pode apagar a emulação nem o agente.
- Aba fora da tela não emite screencast: captura periódica.
- Terminal aberto no celular não pode roubar a saída nem redimensionar o do computador.
- Página HTTP sem `crypto.subtle`/`randomUUID`: só @noble e `getRandomValues`.

## Tarefas
- [ ] 1. Permissões: regra `browser`, `TrustedDevice.browser`, `setBrowser`, `phone` no hello, política do celular.
- [ ] 2. Pareamento do celular (URL do QR + 6 caracteres), testes de código certo/errado/reusado/expirado/revogado.
- [ ] 3. `mobile-static.ts` e teste de autenticação obrigatória.
- [ ] 4. Espelho: `mirror-input.ts` (puro), `mirror.ts`, `mirror-ipc.ts`.
- [ ] 5. Terminal remoto: saída só para o dispositivo dono.
- [ ] 6. Filtro Vivo no estado remoto.
- [ ] 7. UI móvel (`src/renderer/src/mobile/`) e UI do computador.
- [ ] 8. `docs/remote-mobile.md`, verificação prática, commit e queue_apply.

Cada tarefa: teste antes, `node --test <arquivo>`, depois `npm run typecheck`.

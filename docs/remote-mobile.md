# Acesso remoto pelo celular

Acompanhar e controlar o BrandyTerm (Mac ou Windows) por uma página aberta no celular, sem instalar app.
**Funciona só na rede local** (mesma Wi-Fi). Vem desligado.

## Como usar

1. No computador, abra **Acesso remoto** na barra lateral e ligue. No Windows, libere o app no firewall em **redes privadas**.
2. Clique em **Parear celular**. Aparecem um QR code e 6 caracteres; a janela vale 2 minutos, para um único pareamento,
   e fecha depois de 3 tentativas erradas.
3. Leia o QR com a câmera do celular e digite os 6 caracteres. Sem os dois não há pareamento.
4. O celular entra na lista de aparelhos pareados, onde há duas permissões e o botão **Remover**:
   - **Navegador** (ligado por padrão): ver e controlar o navegador interno.
   - **Terminal** (desligado por padrão, pede confirmação): um shell no computador, dentro da pasta do projeto.

**Outro computador:** no celular, **Adicionar computador**. Escolha um dos computadores vistos na rede (ou digite
`ip:porta`) e use o código de 16 caracteres de **Parear novo aparelho** daquele computador.

## O que dá para fazer

- Ver computadores (nome e Mac/Windows), projetos, threads, a atividade delas ao vivo e os logs dos processos.
- Responder perguntas, mandar mensagem às threads e ao coordenador.
- Aprovar **uma ação por vez** ou negar. "Permitir tudo" é recusado pelo computador quando vem de um celular.
- Parar um processo, com confirmação. Remover projeto não existe na página do celular.
- Ver e usar o navegador interno: toque, rolagem, digitação, campos de senha, endereço, voltar/avançar e abas.
  É a mesma aba e a mesma sessão que o agente usa, então um login feito pelo celular vale para ele.
- Usar um terminal, se liberado.

## A página no celular

- Usa o mesmo tema do computador pareado (mesmos tokens de `themes/`) e acompanha a troca de tema.
- Navegação: computadores → projetos → coordenador, threads e processos. Spinner = em execução; âmbar = aguardando você.
- Mensagens com o mesmo renderizador de markdown do app (listas, tabelas, blocos de código, links). Links para
  arquivos do projeto não abrem no celular.
- Atividade ao vivo e logs de processos com cores ANSI, fonte mono e rolagem lateral; acompanham o fim da saída até
  você rolar para cima.
- Perguntas e aprovações em cartões com botões grandes; a caixa de mensagem fica fixa embaixo, acima do teclado e da
  safe area.
- Navegador espelhado em tela cheia, com zoom por pinça ou pelos botões; com zoom, arrastar move a imagem.

## Instalar na tela de início

- **iPhone/iPad:** no Safari, Compartilhar → **Adicionar à Tela de Início**. Abre em tela cheia, com o ícone do app. O
  armazenamento é separado do Safari: dentro do app instalado, use **Parear com código** e o código de 16 caracteres de
  **Parear novo aparelho**. O computador lista isso como mais um aparelho (remova o do Safari se não for usar).
- **Android:** o Chrome só instala como app (sem barra de endereço) páginas em HTTPS. Em HTTP, "Adicionar à tela
  inicial" cria um atalho que abre no navegador.

Em desenvolvimento (`npm run dev`), a página do celular é recompilada em `out/mobile` a cada mudança. Depois de mudar
`electron.vite.config.ts` ou `scripts/phone-page-dev.ts`, reinicie o `npm run dev`.

## Segurança

- Sem pareamento só são servidos os arquivos estáticos da página (`/m` e `/assets/*`). Dados e comandos passam por um
  WebSocket cifrado na camada do app (X25519 + cifra autenticada), aberto só para chaves pareadas.
- Cada aparelho tem a própria chave (é o "token" dele). **Remover** derruba a conexão na hora, para o espelho do
  navegador e impede reconectar. Desligar o Acesso remoto fecha a porta.
- Só são aceitas conexões vindas de IPv4 privado por uma interface de rede local (VPN e loopback são recusados).
- O texto digitado no navegador espelhado e as imagens dele não são registrados em log.
- O chat geral não fica disponível para aparelhos remotos.
- Projetos marcados como ocultos, ou cuja pasta leve a `~/notas/Vivo`, não aparecem para aparelhos remotos.

### Riscos que continuam

- **A página chega por HTTP, sem TLS.** O tráfego do app é cifrado, mas a entrega do JavaScript não é autenticada:
  quem controla a rede (Wi-Fi pública ou hostil) pode trocar a página e roubar o código ou a chave. Use só em rede
  de confiança.
- A chave do celular fica no `localStorage` do navegador. Quem tem o celular desbloqueado tem o acesso; remova o
  aparelho no computador se perder o celular.
- **Terminal é um shell completo:** alcança qualquer arquivo do usuário, inclusive `~/notas/Vivo`. O filtro de
  projetos não vale dentro dele. O mesmo cuidado serve para o texto que uma thread escreve nas mensagens e para o
  que está aberto no navegador interno: o filtro olha a pasta do projeto, não o conteúdo.
- Com **Navegador** ligado, o celular usa as sessões logadas do navegador interno.

## Limites conhecidos

- O terminal do celular é um shell próprio; o que já está aberto no computador não aparece nele. Ele continua rodando
  se o celular desconectar, e a lista de processos não diz que veio do celular.
- A lista de computadores fica guardada na página do primeiro computador pareado, identificada pelo `ip:porta`.
  Se o IP dele mudar, é preciso parear de novo (um IP fixo no roteador evita isso).
- Um celular removido enquanto estava desconectado só vê que não consegue conectar.
- As mensagens pelo celular não levam anexos.

## Efeitos no computador

- Para haver imagem com a tela bloqueada ou a janela coberta, o app liga a opção do Chromium
  `disable-backgrounding-occluded-windows`. Ela vale **sempre e para o app todo**, mesmo com o Acesso remoto
  desligado (precisa ser definida antes de o app iniciar), e pode gastar um pouco mais de energia.
- Uma aba que não está na tela só é desenhada se estiver presa à janela. Enquanto o celular a espelha, ela fica
  fora da área visível, restando 1 px de largura na borda esquerda da janela.

## Fora da rede local (não implementado)

| Opção | Precisa | O que mudaria no app |
|---|---|---|
| **Tailscale** (recomendada) | conta e o app nos computadores e no celular | opção para aceitar a interface e os endereços da VPN (`lan.ts` hoje os recusa) e usar esse endereço no QR |
| Cloudflare Tunnel | conta, domínio e `cloudflared` em cada computador | aceitar a conexão local do túnel, usar `https`/`wss` e uma proteção extra de acesso, pois a porta passa a ter URL pública |
| Só rede local | nada | nada |

Com Tailscale o tráfego já vai cifrado entre os aparelhos e nada fica exposto à internet pública.

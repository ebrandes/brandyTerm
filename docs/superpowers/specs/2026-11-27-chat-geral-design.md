# Chat geral (fora de projeto): design

Data: 2026-11-27 · Estado: aprovado e implementado

## Intenção
Hoje toda conversa vive dentro de um projeto. O chat geral é um lugar para falar com Claude, Codex ou Antigravity sem escolher projeto antes: pergunta solta é respondida ali; pedido sobre um projeto vai para o coordenador dele. Caso de teste real: investigar a queda de vendas do Moodverse partindo do chat geral.

## Objetivos
- Item "Chat geral" na barra lateral, acima de "Projetos", com seletor só dos agentes instalados.
- Responder, encaminhar, propor abrir pasta ou clonar, ou perguntar quando houver ambiguidade.
- Histórico persiste entre reinícios e entra na retenção/arquivo morto.

## Fora do escopo
- Ferramentas no chat geral (web, arquivos, conectores, navegador). Dar ferramentas depois exige execução do tipo thread e aprovações na tela; é outro projeto.
- Anexos e `/comandos`. Acesso por máquinas pareadas.

Seria falha mesmo funcionando: clonar, criar pasta ou cadastrar sem confirmação; encaminhar uma pergunta solta sem o usuário querer; o chat geral ler arquivos do computador.

## Abordagens
- **A, sem ferramentas (escolhida pelo usuário):** o modelo devolve uma decisão, o app confere, o processo principal executa. Simples e seguro; sem web/arquivos.
- **B, como uma thread:** ferramentas e aprovações em pasta neutra. Mais capaz e bem maior; precisaria barrar leitura de `~/notas/Vivo`.
- **Descartada:** rotear só pelo nome, sem modelo. Falha quando o nome não é citado.

## Como funciona
1. A mensagem roda numa pasta vazia em userData, `tools: 'none'`, uma por vez (fila).
2. O modelo devolve JSON `{reply, project?, repo?}`. O prompt leva só os nomes dos projetos, sem caminhos.
3. Código puro decide:
   - `project` bate com um projeto cadastrado (sem acento/caixa; ignora demo, arquivado e de máquina remota): encaminha por `engine.send` (fila se ocupado). Vai o texto original do usuário. Cartão "Encaminhado a X" com "Abrir projeto".
   - Mais de um bate: cartão com um botão por opção.
   - O texto cita um nome, mas o modelo só respondeu: mostra a resposta e um botão "Encaminhar a X".
   - Projeto não cadastrado: procura pasta (2 níveis sob os pais dos projetos e `~/Projects`; nunca em `~/notas`). Uma: propõe abrir. Várias: pergunta. Nenhuma: pede o caminho ou a URL do repositório.
   - Há repositório: propõe clonar. A URL precisa estar escrita pelo usuário numa mensagem do chat (URL inventada pelo modelo é recusada); só `https://`, `ssh://` ou `git@host:org/repo`.
4. Proposta mostra caminho, URL e destino por extenso, com "Confirmar" e "Cancelar". O renderer manda só o id e o índice da opção; os valores vêm do estado do main. Confirmado: clona se preciso, cadastra, encaminha.

## Regras e restrições
- **Codex:** `tools: 'none'` hoje é só sandbox de leitura, e ele ainda lê arquivos e roda comandos. No chat geral, cada execução desliga as ferramentas por flag (`--disable shell_tool`, `unified_exec` e demais) e usa `--ignore-user-config` para não carregar MCPs do usuário, sem tocar `~/.codex`. Aceite: execução real não consegue ler um arquivo-isca. Se não der para garantir, volto ao usuário antes de liberar o Codex.
- **Antigravity:** segue como está (pasta temporária vazia, só leitura). Com ele selecionado, recusa propor ou confirmar pasta que alcance `~/notas/Vivo`.
- **Claude:** sem ferramentas, sem hooks nem MCPs do usuário. Não toca `~/.claude`.
- O coordenador de destino segue a regra atual, mesmo com o chat geral em Antigravity.
- Clone: `git clone -- url destino` sem shell, `GIT_TERMINAL_PROMPT=0`, com timeout e cancelamento; destino inexistente dentro da pasta-pai mais comum dos projetos (senão `~/Projects`).
- Nenhum arquivo de código acima de 400 linhas. Tema Brandy Flat.

## Estado e erros
- `AppState.general` (opcional; estado antigo cria o padrão com o primeiro agente instalado).
- Uma sessão por agente. Sessão nova recebe as últimas linhas da conversa, para trocar de agente sem perder o fio.
- Mais de 7 dias ou além das 200 recentes: `archive/general.json`, escrita atômica, nada é apagado; o chat oferece "Mostrar antigas" (só leitura).
- Reinício: proposta pendente continua; proposta em execução vira falha.
- Falha do agente ou do clone vira mensagem de erro. Botão "Parar" cancela a execução ou o clone. Consumo registrado como tipo `general`.

## Testes
Roteamento: sem projeto, existente, desconhecido, ambíguo, nome citado sem intenção, URL inválida ou inventada. Nada executa antes do "Confirmar". Busca de pastas, clone com `spawn` falso, arquivo morto, canais negados a máquinas pareadas.

## Com quem implementa
Divisão em módulos, nomes, layout dos cartões. As opções de execução ficam numa função só.

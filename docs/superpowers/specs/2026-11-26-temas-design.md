# Temas do BrandyTerm (design curto)

## Intenção

Oferecer 6 temas prontos, 4 escuros e 2 claros, que o usuário escolhe na interface.

## Objetivos e limites

- **Objetivo:** a troca vale na hora, sem reiniciar, em toda a interface, nos
  terminais abertos, nos diagramas Mermaid e no fundo da janela (no Windows,
  também nos botões da barra de título). A escolha continua após reabrir o app.
- **Fora do escopo:** editor, importação e exportação de temas; seguir o tema do
  sistema; tema por projeto; sincronizar a escolha entre computadores.
- **Seria falha:** tela com texto ilegível em algum tema, pedaço da interface que
  fica com cor de outro tema, ou o Brandy ficar visivelmente diferente de hoje.

## Abordagens

- **A. Temas em CSS (escolhida):** um bloco de variáveis por tema; trocar um
  atributo na página muda o tema; terminal e Mermaid leem as mesmas variáveis.
  É simples e segue o que o app já faz. Temas criados pelo usuário exigiriam
  uma camada a mais.
- **B. Temas em TypeScript:** o compilador acusaria cor faltando e facilitaria
  temas personalizados, mas pede mais código e cuidado com a piscada na abertura.
- **Descartada:** inverter cores com filtro (distorce imagens e perde contraste).

O usuário escolheu a A, porque o pedido é um conjunto pronto.

## Temas aprovados (mockups)

| id | Nome | Tipo | fundo | lateral | cartão | linha | texto | apagado | destaque | verde | amarelo | vermelho | terminal | texto do terminal |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| brandy | Brandy | escuro, padrão | #121216 | #0e0e12 | #1a1a21 | #26262f | #ececf2 | #8d8d9c | #8b7cf6 | #4cc38a | #e9b949 | #ef6a6a | #0c0c10 | #dcdce6 |
| meia-noite | Meia-noite | escuro | #0f1626 | #0b101d | #172036 | #25304a | #e4ebfa | #8d9bbb | #4cb8e8 | #52c99a | #e6bd55 | #f07178 | #090e19 | #d3def5 |
| conhaque | Conhaque | escuro | #1a1310 | #140e0c | #241b16 | #372a22 | #f3e9df | #ab978a | #e39a4f | #8fbf72 | #e8c25a | #ee7560 | #110c0a | #eadccd |
| grafite | Grafite | escuro | #161616 | #101010 | #202020 | #363636 | #f5f5f5 | #a8a8a8 | #3ecf8e | #5bd67a | #f2c94c | #ff6b6b | #0a0a0a | #ebebeb |
| papel | Papel | claro | #f7f2e9 | #eee7da | #fffcf5 | #ddd3c2 | #2e2720 | #756a5c | #a4561f | #39743a | #8a6400 | #b23a2e | #fbf7ee | #332b23 |
| claro | Claro | claro | #ffffff | #f3f3f7 | #fafafc | #dfdfe7 | #1c1c24 | #62626f | #5f4bd8 | #1f7a4d | #8a6100 | #c0343a | #fbfbfd | #22222c |

## Como funciona

Os itens marcados com **(proposta)** não foram discutidos na conversa.

- As cores de cada tema ficam em um arquivo CSS próprio. O atributo
  `data-theme` em `<html>` escolhe o tema.
- As cores fixas que mudam com o tema viram variáveis. As que não mudam
  (como cores de marca) podem continuar fixas.
- **(proposta)** Seletor "Tema" no rodapé da Visão geral, junto das outras
  preferências do app: uma linha com uma lista dos 6 nomes.

      Notificações                     [x]
      Compactar coordenador ocioso     [x]
      Tema                    [ Brandy  v ]

- A escolha é salva em cada computador, no armazenamento local da interface.
  Sem escolha ou com valor desconhecido, vale o Brandy.
- **(proposta)** O tema é aplicado antes de desenhar a interface, e o processo
  principal guarda a cor da janela para abrir já na cor certa, sem piscada.
- O terminal atualiza os que já estão abertos. Os diagramas são redesenhados.
- **(proposta)** Os temas claros definem também as 16 cores ANSI do terminal,
  para que o texto colorido continue legível no fundo claro.
- O logo ganha uma versão com texto escuro para os temas claros.

## Como conferir

- **(proposta)** Teste automático: todos os temas definem o mesmo conjunto de
  variáveis, e o texto principal e o apagado têm contraste de pelo menos 4,5:1
  sobre o fundo e os cartões. Se uma cor aprovada não passar, ela é ajustada e o
  usuário é avisado.
- Conferência visual das telas principais nos 6 temas, em uma instância separada
  com dados fictícios.

## Fica a critério de quem constrói

Nomes das variáveis, tons intermediários (hover, linhas fortes, versões
transparentes) e a divisão dos arquivos, sempre com no máximo 400 linhas.

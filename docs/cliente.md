# Contrato do cliente

`apps/web` é a mesa de jogo nova. É desenhada para ser jogada com uma mão num celular em pé e depois ampliada para tablet e computador. Ela não decide regra: desenha a `visao`, narra os `eventos` e oferece as `acoes` que recebeu.

## O que se mantém

A arte atual: terrenos, fronteiras, construções, cavalaria, selo, tipografia e paleta de `expedicao/mesa.css` e `expedicao/mapa.css`. Os arquivos de `assets/` são reaproveitados, reprocessados em tamanhos por densidade. O que muda é a estrutura da tela e a forma de interagir.

## Estrutura

- TypeScript, Vite, React. CSS simples com variáveis; sem biblioteca de componentes.
- `transporte/`: uma interface `Transporte` (`conectar`, `enviar(comando)`, `aoReceber`) com duas implementações: `TransporteOnline` (WebSocket conforme `docs/servidor.md`) e `TransporteLocal` (roda `@vivelas/motor` e `@vivelas/bots` num Web Worker). A mesa não sabe qual está usando.
- `armazem/`: estado único da mesa (visão, ações, prazos, presença, fila de eventos a animar, escolha em andamento). Nada de regra aqui.
- `mesa/`: mapa, folha de ações, mão, placar, narração.
- `textos/`: toda frase mostrada ao jogador, gerada a partir de códigos de evento e de erro. Único lugar com texto em português.
- `saguao/`: entrada, criar e entrar em sala, sala de espera, histórico.

## Preparação e resumos — T8

A preparação local e a sala online apresentam seis estilos mais Surpresa, código público em base 36 (uint32) e prévia gerada pelo motor em um Worker separado. Mudanças rápidas cancelam o Worker anterior. A prévia recebe uma semente de jogo independente e descartável; somente a geografia retorna. A partida real usa a mesma semente de mapa, tamanho e estilo, conservando a sorte privada do jogo. Online, a escolha vem de `sala.config.mapa.opcoes.sementeMapa`; só o anfitrião pode alterá-la.

Níveis locais são escolhidos por bot. A sala online usa `niveisBotDisponiveis` do servidor (fotografias antigas assumem Fácil/Normal), exibe Difícil desabilitado e explica a disponibilidade local. Preparação e espera ocupam `100dvh`, com rolagem interna e comando de início fixo; a configuração adicional sobe como folha no celular e ocupa a lateral no computador.

Uma faixa única de toque sobre o mapa mostra brasão, pontos visíveis e totais de recursos/cartas. Abre o placar; vez e desconexão têm sinais além da cor. Diário e placar mostram as onze somas dos dados e o total de rolagens. No fim, o placar usa `pontosFinais`, e o gráfico acrescenta esses valores a `historicoPontos`, sem reescrever as amostras anteriores. Brasões, padrões de linha e tabela textual complementam as cores.

O transporte local mantém somente um instantâneo para desfazer Casa, Cabeçote, Bastião, ligação ou Sentinela. Qualquer nova tentativa de jogada o invalida. A política exige mesma fase/turno/jogador, RNG e cartas intactos e apenas eventos públicos de construção/pontuação conhecidos; vitória ou revelação impedem desfazer. A restauração substitui visão, cursor e diário e limpa animações/escolhas. O canal e o pedido de desfazer são exclusivos do Worker local, sem comando do motor ou mensagem online.

Os avisos explicam custos impagáveis e traduzem `motivo` quando fornecido. Ações omitidas pelo motor não permitem distinguir falta de lugar, peça ou outro impedimento; a tela não inventa essa causa. Os módulos atuais não emitem `motivo` para essas ausências.

## Tela de jogo no celular (375×812)

```
┌──────────────────────────┐
│ barra fina: vez · relógio │  44 px + área segura
├──────────────────────────┤
│                          │
│          MAPA            │  ocupa todo o resto; arrastar e pinçar
│   (toque = selecionar)   │
│                          │
│  ┌ chip da narração ┐    │
├──────────────────────────┤
│ mão: recursos · cartas   │  uma linha, sempre visível
│ [ AÇÃO PRINCIPAL ]  [⋯]  │  56 px, ao alcance do polegar
└──────────────────────────┘ + área segura inferior
```

Regras da tela:

1. **A página não rola.** A mesa ocupa `100dvh`. Só o mapa se move, por gesto próprio. Painéis são folhas que sobem de baixo.
2. **Uma ação principal por momento**, sempre no mesmo lugar: Rolar, Encerrar turno, Confirmar descarte, Responder troca. O rótulo diz o que vai acontecer.
3. **Escolha obrigatória tem prioridade.** Descartar, mover a cavalaria, escolher vítima, escolher recurso ou responder a uma troca abrem a folha correspondente sozinhos e suspendem qualquer outra interação com o mapa. Nenhum modo anterior intercepta o toque.
4. **Construir em dois toques.** Tocar em ⋯ ou num ponto do mapa abre a folha de ações. Escolher "Casa" fecha a folha e destaca os lugares válidos; tocar num lugar mostra um cartão de confirmação com o custo, e o segundo toque confirma. Tocar fora cancela. Tocar direto num lugar válido do mapa oferece o que dá para construir ali.
5. **Alvo de toque em pixels de tela.** Vértices e arestas têm área de toque de pelo menos 44 px qualquer que seja o zoom. Quando dois alvos disputam o toque, vence o mais próximo; se a distância for parecida, a mesa aproxima o mapa naquele ponto em vez de adivinhar.
6. **Sem passar o mouse.** Tocar num terreno, número, entreposto ou construção abre um cartão de informação. Toque longo faz o mesmo sobre alvos de ação.
7. **Espera explicada.** Fora da vez, a barra diz de quem é a vez e o que ele está fazendo, com o relógio. O jogador pode explorar o mapa, ver placar e histórico e planejar, mas o planejamento nunca bloqueia uma escolha obrigatória.
8. **Trocas numa folha própria**, com a oferta, o pedido, a mão de quem responde e os botões grandes de aceitar e recusar. Aparece para cada jogador no próprio aparelho.
9. **Narração por eventos.** Cada evento vira uma frase curta e uma animação no mapa (dados, produção saindo dos terrenos, peça surgindo). Dá para tocar e abrir o histórico completo.
10. **Conexão.** Perdeu a conexão, a barra avisa e a mesa reconecta sozinha, retomando do último evento. Nenhuma jogada é enviada duas vezes.

## Tablet e computador

A partir de 900 px de largura, a folha de ações vira uma coluna lateral fixa e o placar fica sempre visível. Atalhos de teclado e dicas por foco são acréscimos; nada essencial depende deles.

## Recursos gráficos

- Imagens em WebP ou AVIF em 1x, 2x e 3x, carregadas conforme o zoom e a densidade. Primeiro desenho da mesa com no máximo 1,5 MB transferidos em 4G; o resto chega sob demanda.
- Nenhuma imagem embutida em JavaScript ou CSS.
- O mapa mantém 50 quadros por segundo ao arrastar num aparelho intermediário. Se o SVG não der conta do mapa grande, o terreno passa a ser desenhado em canvas e só as peças e alvos ficam em SVG.
- Aplicativo instalável (manifesto e ícones). Funciona em modo retrato; em paisagem usa o desenho de tablet.

## Acessibilidade

- Contraste AA em texto e em tudo o que diferencia jogadores. Cor de jogador nunca é a única pista: cada um tem também um brasão.
- Todos os controles têm nome acessível. O mapa tem uma lista alternativa das ações disponíveis.
- `prefers-reduced-motion` reduz as animações a trocas simples.

## Testes obrigatórios

1. Playwright em 375×812 com toque: partida local completa contra bots, da fundação à vitória, usando só os controles da tela.
2. Mesmo roteiro online com dois navegadores contra o servidor local.
3. Cada escolha obrigatória (descartar, cavalaria, vítima, recurso, troca) com um modo de construção ativo antes: a escolha funciona.
4. Nenhum controle interativo com menos de 44×44 px na mesa, medido no navegador.
5. A página não rola na mesa em nenhum momento do roteiro.
6. Reconexão: derrubar a rede no meio da partida e voltar.
7. Capturas de tela de referência das telas principais em 375×812 e 1280×800.

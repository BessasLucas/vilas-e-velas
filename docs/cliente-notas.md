# Notas do cliente — T3

## T8 — preparação e recursos da mesa

Implementados estilos, níveis por bot, prévia/código público, estatística, evolução/final revelado, faixa compacta de jogadores, desfazer local e ajustes de cor/rotas/avisos. O mapa é gerado pelo motor em Worker separado; não houve mudança em regras, conteúdo, motor, legado ou `wrangler.jsonc`, nem dependência nova.

O roteiro completo online fixa pela tela Terra Firme e código H (semente de mapa 17); a sorte privada continua independente. Há também roteiro celular com toque × computador com mouse. O jogador do roteiro observa fotografias públicas, escolhe com a estratégia normal e executa intenções exclusivamente nos controles da tela. O limite de 2.500 comandos e a exigência de vitória permanecem.

Os roteiros T8 verificam estilos/níveis, Difícil online desabilitado, igualdade de prévias em duas sessões, estatísticas, final e desfazer, além de dimensões dos controles e ausência de rolagem da página. O roteiro de referências grava preparação, espera/prévia, estatística e resumo final em 375×812 e 1280×800 em `apps/web/test/referencias/`.

Verificação final: `npm run verificar` passou inteiro, com formato, tipos, lint e **536 testes aprovados** (467 Vitest, 3 de imagens, 47 do servidor e 19 herdados). Dois ensaios optativos de medição continuam ignorados na suíte comum. `npm run build:web` passou; o catálogo Playwright reconhece **27 roteiros**. Quatro simulações do jogador do roteiro, com mapa fixo e sementes privadas distintas, chegaram à vitória antes de 2.500 comandos. A regressão de estilo/código enviados antes da confirmação da sala também foi reproduzida e corrigida.

**Navegador e PNG pendentes:** Chromium não foi executado nesta tarefa, conforme a instrução do revisor sobre o sandbox. As capturas existentes não foram apresentadas como novas. Executar `npm run test:e2e` para validar interação, enquadramento, fluidez e gerar as referências. Testes de DOM e geometria não comprovam a aparência real. Também permanece sem causa específica o aviso de ação que o motor omite completamente: expor essa causa exigiria trabalho no motor, fora do limite autorizado nesta tarefa.

---

## Revisão T3.2 — 30/11/2026

### Causa confirmada e correção

Os testes de regressão reproduziram o encerramento da proposta no primeiro tick do bot enquanto o humano ainda não tinha respondido. `pendencias` lista o proponente antes dos respondedores; os dois agendadores escolhiam o primeiro bot sem proteger a resposta humana. No servidor, o prazo do proponente também podia vencer antes dos respondedores. O motor continua permitindo encerrar uma proposta: a espera é política dos agendadores.

- `apps/servidor/src/relogio.ts` impede o proponente bot de agir enquanto houver resposta humana pendente. Respostas individuais e descartes dos outros bots continuam. No alarme, as recusas por prazo antecedem o encerramento; o prazo bloqueado do proponente não gera um ciclo de alarmes imediatos. Cinco testes novos no pool de Workers cobrem resposta humana, dois humanos, prazos e descartes.
- A sessão local passa a publicar e aplicar os prazos humanos de troca e descarte, usando `trocaMs` e `descarteMs` já configurados. Avanços dos bots e retomadas conservam o vencimento original. Os demais relógios locais não foram ampliados nesta tarefa.
- O armazém relaciona cada envio à decisão coletiva e ao seu identificador. Uma fotografia autoritativa que encerra essa decisão torna silenciosa a recusa tardia por `acaoIndisponivel`/`semPendencia`. Erros corrigíveis permanecem no banner. Confirmações/recusas de outros identificadores não liberam o envio atual. Uma nova proposta no mesmo turno mantém sua própria folha. Responder uma proposta encerra a escolha obrigatória mesmo que o motor ainda permita revisar a resposta.
- A categoria A ganhou quatro casos de comando atrasado: troca/descarte × transporte local/online, com autoridade real, fila assíncrona, protocolo, armazém e comando produzido pelas funções da tela. O online em memória continua sem substituir o servidor real em dois navegadores.

### Interface

Troca responde em um toque, com ícones, quantidades, brasão/cor e motivo para aceitação indisponível. As folhas usam rótulos específicos. Ações têm grupos; banco/entrepostos abre um seletor de entrega, recebimento e taxas. Entradas disponíveis aparecem primeiro. Quando o motor omite uma ação e não informa o motivo, a interface mostra “Sem opção disponível agora”; não deduz se faltou lugar ou peça. Essa limitação permanece enquanto o contrato não fornecer esses motivos.

A folha de ações abre até 60% da altura no celular e amplia/recolhe pelo puxador, também acionável por teclado. Rotas usam a arte de estrada ao longo da aresta, com filete colorido; barcos usam a arte colorida sobre a ligação. Brasões ficam nas construções. Arestas legais têm destaque contínuo e faixa de toque de 44 px. O título do mapa fica oculto no celular; a câmera considera a área livre, controles e narração. A barra explica o que falta escolher e mostra nome/brasão/decisão do rival durante a espera.

### Verificação e limites

`npm run verificar` passou na árvore final: formato, tipos, lint e **391 testes** (338 Vitest, 3 de imagens, 38 no pool de Workers e 12 herdados). `npm run build:web` passou e o catálogo Playwright contém 19 testes (os 17 anteriores mais resposta em um toque e folha/banco). A tentativa de executar o teste de controles em Chromium falhou **antes de abrir a página**, no lançamento de `chromium_headless_shell`, com `MachPortRendezvousServer: Permission denied (1100)`. Isso não é resultado funcional da mesa; nenhuma captura foi regenerada nesta rodada.

Continuam exigindo navegador: os 19 roteiros (sobretudo a partida local completa e online/reconexão), resposta com oferta extensa sem ocultar botões, arraste por toque, enquadramento em 375×812 e 1280×800, legibilidade/cores das ligações, pulso e movimento reduzido, alvos reais de 44 px, áreas seguras, transferência inicial e fluidez. Testes DOM/geometria não comprovam esses aspectos visuais.

Nenhum motor, conjunto de regras, código herdado, infraestrutura ou protocolo foi alterado. Sem dependências novas, commit, push ou troca de branch.

---

## Revisão T3.1 — 30/11/2026

A revisão usa as quatro capturas fornecidas pelo revisor em 375×812. Os registros de T3 abaixo são históricos; esta rodada acrescenta testes de integração sem navegador e testes de DOM. A aprovação visual e os roteiros reais de Playwright continuam pendentes de execução pelo revisor.

### Causa das três falhas de fundação

A fotografia do armazém já recebia as ações novas. O defeito estava em `escolha.acao`: `Mesa.enviar` limpava a escolha antes de a confirmação chegar, e o efeito de fundação recriava `colocarCasaInicial` a partir da fotografia anterior. O armazém conservava a escolha opcional quando fase e turno eram iguais — exatamente a transição Casa → ligação. A narração e a visão avançavam, mas o próximo comando continuava sendo Casa e era recusado.

| Roteiro informado | Mecanismo reproduzido e correção |
| --- | --- |
| Local (`mesa.spec.ts`) | Resposta assíncrona do Worker permitia recriar Casa durante o envio. Limpeza atômica no envio, bloqueio da recriação enquanto aguarda e invalidação da escolha na confirmação. |
| Online em dois aparelhos (`online.spec.ts`) | Mesmo estado de escolha obsoleto. O cabeçalho mostrava ligação porque usava os prazos novos do servidor; isso não atualizava a escolha guardada. A mesma correção do armazém cobre esse caminho. |
| Queda e retomada (`online.spec.ts`) | A escolha precisava ser reconciliada com a fotografia recebida também na retomada. O teste perde a confirmação da Casa, reconecta e reenvia o mesmo identificador, conferindo uma única Casa e a próxima ligação válida. |

Não foi encontrada evidência de aresta incorreta ou ausência de `peca` como causa original: os valores únicos já vinham dos parâmetros iniciais. As funções puras compartilhadas agora cobrem também a montagem de lugares, a preservação de `rota`/`barco`, a validação do formulário e a criação do comando. A associação final com os três roteiros de navegador deve ser confirmada executando Playwright.

### Implementação e evidências novas

- `mesa/escolhas.ts` concentra a projeção de ações em escolhas/lugares e comandos, usada pelos componentes e pela integração. O armazém descarta a escolha após confirmação e quando a ação deixa de existir na nova fotografia.
- A integração A joga 24 partidas completas (três formatos × quatro combinações de módulos × dois transportes), percorrendo filas assíncronas, armazém e as mesmas funções puras da tela; compara as ações e peças após cada avanço. Um 25º teste cobre perda da confirmação e retomada idempotente. O adaptador local injeta `SessaoLocal` no lugar da fronteira Worker; o online usa WebSocket em memória, valida o protocolo e usa a sessão como autoridade. Não substitui o teste de dois navegadores contra o servidor real.
- Os testes B usam `happy-dom` e `@testing-library/react`: Casa → ligação com resposta adiada, peças presentes no DOM imediatamente, seis decisões obrigatórias interrompendo construção já selecionada, aceitar/recusar troca recebida e os limites do descarte.
- O helper Playwright anexa JSON com fotografia anterior e posterior, fase, pendência, ações disponíveis, último comando, assento e erro. Não contém estado secreto do motor.
- Câmera abre na maior ilha habitável ou numa Casa da ilha com mais construções próprias, com hexágono de aproximadamente 100 px; isso evita focar o mar entre territórios dispersos. A visão geral reduz os medalhões, retira os alvos de construção e aproxima a região tocada. O desempate calcula a distância entre os alvos; a seleção é deslocada para a área livre medida acima da folha.
- Prévia e anel na cor do jogador, brasões nas peças, recurso/probabilidade nos medalhões, destaque dos números fortes e símbolo próprio do deserto. Mar em uma superfície contínua; grade navegável destacada ao escolher Barco. Confirmação usa “Trocar lugar”. Há 28 testes adicionais de câmera e DOM do mapa, incluindo redimensionamento, visão geral, ambiguidade, território disperso e prévias de evolução/fortificação.
- CSS formatado e organizado em seções; os arquivos CSS do cliente entram na verificação de formato. Arte gerada automaticamente nos comandos de desenvolvimento, build e E2E, com cache por conteúdo e reparo somente dos derivados ausentes.

`npm run verificar` passou na árvore final: formato, tipos, lint, 300 testes Vitest, 3 de cache de imagens, 33 do servidor e 12 herdados. `npm run build:web` passou reutilizando a arte; `npm run test:e2e -- --list` reconheceu 17 testes. A execução dos 17 testes em Chromium não foi realizada nesta rodada.

As dependências novas são apenas as duas de desenvolvimento autorizadas para B. Nenhum arquivo herdado, regra, motor ou servidor foi alterado. Sem commit, push ou troca de branch.

Permanecem para o navegador: os 17 roteiros Playwright, inspeção do enquadramento/oclusão/contraste com toque em 375×812, referências desktop, área segura, transferência inicial e desempenho durante gestos. Os testes de DOM/geometria comprovam estado e cálculos; não comprovam esses aspectos visuais.

---

## Registro histórico da entrega T3

## Estado da entrega

Implementação disponível para revisão em `apps/web`, mas **T3 ainda não atende ao critério de pronto**. O ambiente impediu abrir o navegador. Não houve inspeção visual da mesa herdada, partida completa pelos controles, revisão visual da mesa nova, geração dos 18 PNG ou medição de transferência/quadros por segundo. Não se deve publicar nem tratar a validação estática como substituto dessas evidências.

Em 30/11/2026:

- `npm run dev` abriu o legado na porta 8123, mas o Chromium falhou antes de navegar, com `MachPortRendezvousServer: Permission denied (1100)`.
- O navegador integrado retornou `The browser access host is unavailable`.
- A revisão automática rejeitou o acesso ao Google Chrome nativo, informando apenas que o aplicativo não estava aprovado.
- `npm run test:e2e -- --grep 'todos os controles' --max-failures=1` conseguiu iniciar o Vite, mas o teste falhou em `browserType.launch`, antes da primeira tela.

## Decisões de desenho e interação

A mesa ocupa `100dvh`, com uma barra de vez, o mapa, a mão e o comando principal fixos. A folha inferior tem rolagem própria e deixa o comando no mesmo lugar. A partir de 900 px, ou em paisagem larga, a folha ocupa uma coluna de 384 px e o placar fica visível. A coluna comporta os sete controles da mão sem reduzi-los abaixo de 44 px.

A paleta, as pilhas tipográficas nativas, o selo, as texturas, os marcos e as fotografias de peças vêm da arte herdada. Telhados, velas e guias das Rotas recebem as seis cores de apresentação por máscaras vetoriais sobre as imagens originais. Cada jogador também tem brasão; as ligações têm padrões e brasões, para não depender apenas da cor. Os números são medalhões escuros com aro de papel claro, mantidos em pixels de tela ao aproximar.

O terreno usa imagens em polígonos SVG. A projeção vertical de 0,72 acompanha a vista herdada. Alvos são retângulos transparentes de 44×44 em uma camada de coordenadas da tela, separada da escala do mundo. O desempate considera a distância ao toque; diferenças inferiores a 6 px aproximam a câmera. IDs e posições continuam sendo os recebidos na geografia. Os formulários oferecem também listas de lugares descritos pelos terrenos e números próximos.

Uma construção seleciona o tipo, destaca os lugares e exige confirmação. Um toque direto em local com várias ações mostra as alternativas. Arrastar, pinçar e usar os controles de zoom não envia comando. Toque longo e toque de inspeção abrem informação; o mapa não depende de hover.

Descartar, mover cavalaria, roubar, escolher recurso, Safra Extra e responder troca substituem a seleção anterior. Durante essas decisões os painéis acessórios ficam indisponíveis. A seleção de recursos de descarte é preservada quando chega um avanço de outro jogador. Opções únicas recebem parâmetros explícitos e continuam visíveis.

O diário conserva todos os eventos visíveis. A fila visual mostra os eventos em sequência, com dados, produção e surgimento de peças; movimento reduzido usa transições simples. Para uma reconexão não reproduzir minutos de efeitos atrasados, apenas os seis últimos eventos recuperados entram na fila visual; durante o jogo a fila tem até 24 efeitos. O histórico não sofre esse corte.

O modo local não restaura automaticamente partidas antigas. O online persiste em `sessionStorage` apenas a referência da sala e a identidade de desenvolvimento, quando aplicável; a visão é obtida novamente do servidor após `/api/eu`. Isso também evita que duas abas de teste compartilhem identidades locais sem intenção.

## Arquitetura

`TransporteLocal` executa motor e bots dentro de um Web Worker. `TransporteOnline` valida mensagens do protocolo, retoma pelo cursor de eventos e reenvia a intenção pendente com o mesmo identificador após `bemVindo`. A mesa recebe fotografias completas; não importa funções de regra. O armazém usa `useSyncExternalStore`.

Todos os parâmetros enumeráveis dos comandos são construídos a partir de `acoes.alvos`. Descarte e oferta interpretam `limites`; custos e permissões não são recalculados. Módulos Bando e Contratos usam o mesmo mecanismo. Textos de eventos e erros ficam em `src/textos`, com testes do catálogo e dos códigos documentados/emitidos.

Não foi necessário alterar protocolo, motor, regras, servidor ou arquivos herdados. Os arquivos auxiliares alterados na raiz integram workspace, tipos, lint e testes. O job de Playwright está separado em `.github/workflows/e2e.yml`.

## Recursos e orçamento

`apps/web/scripts/imagens.mjs` gera WebP e AVIF em 1x/2x/3x, sem imagem embutida em JavaScript ou CSS. O catálogo em `apps/web/public/arte/catalogo.json` registra dimensões e bytes de cada arquivo. A seleção do mapa usa largura projetada e densidade do aparelho. As fontes continuam nativas, sem transferência de fontes externas.

Medições de **arquivos**, anteriores à execução no navegador:

| Grupo | Bytes |
|---|---:|
| Oito texturas principais em WebP 1x | 33.800 |
| Oito texturas principais em WebP 2x | 140.886 |
| Oito texturas principais em WebP 3x | 310.990 |
| Fundo da entrada em WebP 1x | 35.006 |
| Biblioteca gerada, somando 402 variantes WebP/AVIF | cerca de 4,67 MB |

O build também informa os tamanhos dos arquivos de aplicação e sua compressão. Isso **não é o peso transferido no primeiro desenho**. Esse peso permanece **não medido**, assim como a conformidade com 1,5 MB em 4G.

Para obter a medição reproduzível:

```sh
npm run build:web
npm run preview --workspace @vivelas/web
node apps/web/scripts/medir-transferencia.mjs
```

O script inicia Chromium com tela 375×812, densidade 2, cache vazio, download de 1,6 Mbps e latência de 150 ms. Entra no modo local pelos controles, aguarda imagens HTML/SVG e grava `apps/web/test/transferencia.json`. Inclui entrada, JavaScript, Worker, CSS e arte carregada até a mesa. Não há resultado inventado quando o navegador não inicia.

## Evidências e testes

- Testes unitários: transporte, idempotência/reconexão, prioridade obrigatória, catálogo de textos, API/identidade, retomada de sala, geometria de toque, formulários, renderização de todos os cenários e fronteira de importação.
- Renderização unitária usa HTML estático; comprova a projeção React, **não** aparência, layout, toque ou desempenho.
- Smoke contra o Worker real: duas conexões, entrada/início, primeira jogada e reconexão com retomada de `n:1` passaram.
- `npm run verificar` passou com tipos, lint, formatação, testes novos/servidor/herdados. A última execução completa registrada tinha 235 testes nos pacotes/cliente, 33 no servidor e 12 herdados.
- `npm run build:web` passou.
- `npm run test:e2e -- --list` reconhece 17 testes. A execução real segue bloqueada no lançamento do navegador.

Rastreabilidade dos sete grupos obrigatórios:

| Contrato | Teste |
|---|---|
| 1. Partida local completa com toque | `test/mesa.spec.ts`, `test/partida.ts` |
| 2. Partida online em dois contextos | `test/online.spec.ts`, `test/partida.ts` |
| 3. Decisão obrigatória interrompe construção/painel | `test/mesa.spec.ts`; seis decisões e três painéis |
| 4. Área mínima de 44×44 | `test/mesa.spec.ts`; cenários, aproximação e afastamento |
| 5. Página sem rolagem | verificação a cada jogada em `test/partida.ts` e todas as fases em `mesa.spec.ts` |
| 6. Reconexão | `test/online.spec.ts` com rede desligada, retomada do cursor e eventos sem repetição |
| 7. Referências em duas resoluções | `test/mesa.spec.ts`, destino `test/referencias/` |

A bancada `test/cenarios.html` usa um transporte de teste e estado preparado fora da aplicação. Não há console secreto, comando automático humano ou injeção de estado no cliente de produção. As partidas completas usam somente controles da interface.

## Diferenças em relação ao legado e pontos abaixo do desejado

- A estrutura vertical foi substituída por mapa limitado ao espaço disponível e comandos fixos, para evitar ações abaixo da dobra. A eficácia em aparelho real ainda precisa ser observada.
- A superfície de terreno é um mosaico de imagens por hexágono, sem reproduzir a composição contínua em canvas do legado. As imagens e marcos são preservados, mas a fidelidade da transição entre terrenos ainda exige revisão visual.
- Planejamento fora da vez é exploração e inspeção do mapa. Não há simulação de permissões nem peças hipotéticas calculadas pelo cliente.
- Os formulários de Bando, contratos e cartas cobrem os parâmetros recebidos, porém ainda precisam da revisão de clareza e hierarquia com uma partida real.
- Não houve avaliação visual de contraste das seis cores, números sobre terrenos ou áreas seguras; CSS e brasões são implementação, não prova dessa qualidade.
- Não há medição que comprove 50 quadros por segundo em aparelho intermediário. SVG foi mantido até obter essa evidência.
- Os 18 PNG não existem ainda. Os nomes esperados e a pendência estão em `apps/web/test/referencias/README.md`.

As únicas dependências adicionais às autorizadas são `@types/react` e `@types/react-dom`, necessárias para TypeScript estrito; são dependências de desenvolvimento. Não houve commit, push ou troca de branch.

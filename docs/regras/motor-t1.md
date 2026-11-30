# Motor de regras — T1

## Módulos e barramento

1. `nucleo.ts` valida a fronteira JSON, resolve a versão, despacha comandos e cria contextos efêmeros.
2. Cada módulo fornece a mesma interface `Modulo`: definições, validação, estado inicial, comandos, consultas, ganchos, ações, visão e pendências.
3. A lista de módulos ativos e a ordem de resolução vêm do conjunto de regras versionado.
4. `preparacao` monta a ordem em cobra e oferece Casas e ligações iniciais.
5. `producao` rola dados, produz e avança o turno, abrindo os ganchos antes e depois da produção.
6. `cavalaria` resolve sete, descartes, movimento, roubo e escolha de recurso.
7. `construcao` controla Casas, Cabeçotes, Rotas, Barcos e movimento marítimo.
8. `comercio` oferece banco/entrepostos e os serviços públicos `podePagar` e `pagarCusto`.
9. `trocas` trata propostas, respostas individuais, fechamento e cancelamento.
10. `cartas` gerencia o baralho privado, compras e os seis tipos de carta.
11. `tecnologias` aplica as pesquisas definidas em conteúdo; `pontuacao` resolve títulos e vitória.
12. `estatisticas` escuta pagamento, produção e banco, mantendo sua própria fatia privada por jogador.
13. `bando` usa `aoRolarAntesProducao` e `aposProduzir`; `contratos` usa fim de turno e fim de rodada.
14. Expansões contribuem por `ocupacaoVertice`, `somarPontos` e `visaoJogador`; não são importadas por módulos-base.
15. Eventos são sequenciais, retornados por comando; o estado guarda apenas o próximo número, sem histórico nem texto.
16. Módulos podem solicitar `pontuar` e emitir eventos, sem privilégio reservado ao jogo-base.

## Estado, geografia e pureza

O estado persiste as construções, ligações e fatias de módulos. Pontos, Maior Rede e Pioneiro são calculados a partir das peças e dos títulos; a posse atual do título precisa persistir para desempates. Uma ligação vazia só persiste quando tem o turno histórico que o legado conserva.

A geografia aleatória é representada por tuplas de terrenos `(q,r,ilha,tipo,numero)` e entrepostos `(recurso,a,b)`. Essa representação guarda o resultado caro dos sorteios (inclusive até 400 tentativas dos números), em cerca de 0,7–1,2 KB. Coordenadas de desenho, vizinhanças, mares, vértices e arestas são reconstruídos em cada contexto. Não há cache global, propriedades ocultas, funções no estado nem dependência da identidade do objeto. A semente pública continua suficiente para reconstruir o mesmo mapa, comprovado por 900 mapas completos.

`aplicar` copia apenas os dados compactos. O rascunho recebe todas as mutações; recusas descartam o rascunho. O gerador mulberry32 é `{estado:number}`, independente da geografia. Os registros de conteúdo são congelados profundamente; os resolvedores devolvem cópias isoladas. Não há dependência nova externa de produção; motor depende somente do pacote interno `@vivelas/conteudo`.

## Consumindo ações

Cada entrada enumerável cobre o produto cartesiano de `alvos`. Pares dependentes, como origem e destino de Barco, aparecem em entradas separadas por origem. `pagavel:false` indica uma possibilidade sem recursos suficientes e não autoriza comando.

Duas entradas são parametrizadas para evitar uma lista exponencial de mãos:

- `descartar`: `limites.quantidade` é a soma exata; `limites.maximos` limita cada recurso; `limites.parametros` nomeia `recursos`. Quantidades são inteiros não negativos e recursos desconhecidos são recusados.
- `proporTroca`: `ofertaMaxima` limita a oferta pela mão; `pedidoMaximo` limita cada recurso pedido; `recursos` lista as chaves; `minimoPorMao` exige ao menos uma unidade em cada lado; `semSobreposicao` impede oferecer e pedir o mesmo recurso. Os parâmetros são `oferta` e `pedido`.

IDs dos jogadores não precisam coincidir com posições no array. Nomes e cores não entram no estado. O cliente deve pedir apenas as ações do observador autenticado; `acoesLegais` é uma consulta de autoridade e recebe o estado completo, não a visão redigida.

## Validação e repetição

`npm run verificar` executa tipos, lint, testes de contrato/regras/geografia/paridade e testes herdados. A paridade normal distribui 300 partidas completas em seis arquivos de teste, sem modificar o gerador das partidas para escolher ações. Os pesos do sorteio favorecem progresso e expansão; as decisões continuam sendo escolhidas dos alvos publicados por `acoesLegais`.

A variante longa é `PARIDADE_PARTIDAS=5000 npm run test:novo`. Cada lote imprime partidas, jogadas, recusas e duração. Opcionalmente, `PARIDADE_DIAGNOSTICO=/tmp/paridade.jsonl` grava sementes implícitas pelo índice, turnos e duração por partida. Toda divergência contém formato, número de jogadores, módulos, sementes, índice, comando e primeiro caminho divergente.

Veja [eventos.md](eventos.md) para o catálogo, [desvios-do-legado.md](desvios-do-legado.md) para D1–D8 e [achados-do-legado.md](achados-do-legado.md) para comportamentos preservados.

## Pontos práticos do contrato

O contrato não especifica como representar correlações entre parâmetros nem mãos combinatórias. A implementação adota entradas separadas por origem e restrições explícitas em `limites`, descritas acima. Proposta para uma próxima revisão: tornar esses limites uma união tipada no contrato, em vez de `Record<string,Json>`.

`acaoPadrao` não pode devolver um comando sorteado e simultaneamente registrar o consumo do gerador, pois retorna apenas `Comando|null` e deve ser pura. A intenção `padrao` resolve isso sem alterar a assinatura; convém documentá-la no contrato futuro.

A API de criação não retorna eventos. O evento `preparacaoIniciada` é emitido no primeiro comando aceito; assim a sequência observável começa em zero e não se guarda um histórico dentro do estado. Convém explicitar esse momento numa próxima revisão do contrato.

Nenhuma alteração foi feita em `docs/motor.md`.

## Rastreabilidade dos testes obrigatórios

| Item do contrato | Evidência executável |
|---|---|
| 1. Paridade | `test/paridade/geografia.test.ts` (900 mapas), `lote-1` a `lote-6.test.ts` (300/5.000 partidas completas), `desvios.test.ts` (D1–D3) e `eventos.ts` (D5). |
| 2. Ações | `test/contrato.test.ts`: produtos cartesianos de alvos; interpretação de limites; comandos conhecidos aleatórios, parâmetros omitidos/extras e entradas não JSON. |
| 3. Determinismo | Repetição de configuração, sementes e comandos, comparando estado e todos os eventos. |
| 4. Serialização | Round-trip a cada jogada, equivalência das jogadas seguintes, normalização de zero negativo e geografia compacta. |
| 5. Visão | Alterações de segredos rivais não mudam a visão; destinatários dos cinco eventos privados são conferidos. |
| 6. Progresso | Oito combinações de escolhas padrão/aleatórias e expansões até fim ou 1.000 turnos, sem pendência sem ação. |
| 7. Fronteira | `test/fronteira.test.ts`: inspeção AST, incluindo imports dinâmicos, `require`, reexportações e acessos por colchetes às APIs proibidas. |
| 8. Casos nomeados | `test/regras/`: preparação, produção/cavalaria, construção, comércio/tecnologias, cartas, pontuação, Bando e Contratos. |

O microbenchmark de contrato usa 1.000 comandos padrão depois de aquecimento. A paridade também mede separadamente o tempo de `aplicar` em partidas reais de mapa grande com quatro jogadores, incluindo construção, redes e expansões. As medições não incluem o tempo de escolher a ação nem de traduzir/comparar o oráculo.

A fronteira de formato segue `online/motor.cjs`: quantidades inteiras não negativas, peças conhecidas e no máximo cinco unidades de cada recurso no pedido de troca. A função local `Regras.proporTroca` aceita seis ou mais, assim como outras funções locais presumem validação prévia da interface; o servidor já os recusa antes de executar a regra. `paridade/formatos.test.ts` demonstra a diferença local/servidor/novo. Esse limite está em `conteudo`, não escondido no validador, e é tratado como formato de entrada herdado do servidor.

# Entrega T5

## Mudanças por pacote

- **Conteúdo:** clássico v2 com pesquisas de cinco recursos, registro da edição atual por `resolverRegrasAtuais`, seis estilos descritos por dados. O arquivo `classico-v1.ts` permanece intocado.
- **Motor:** estilos explícitos/sorteados, estilo resolvido público, esquema 2 e migração do esquema 1, contagem das somas e histórico dos pontos visíveis. API de simulação restrita a visões para os bots.
- **Bots:** fácil com um terço de decisões ao acaso, normal preservado, difícil com determinização e comparação de alternativas, margem em favor da referência normal e heurísticas de troca/descarte/bloqueio. Orçamento configurável; servidor, aparelho e fábrica compartilham o padrão validado.
- **Protocolo/servidor:** validação de estilo e nível; anfitrião preenche/configura bots; nível persiste no assento do DO. Substitutos humanos usam normal. Novas partidas usam a edição atual e estilo sorteado.
- **Web:** transporte local recebe estilos e níveis por assento, novos textos e tipos; configurações atuais usam os padrões. Nenhum seletor ou tela foi acrescentado.

## Preservação e escolhas

Os 12 arquivos de reprodução em `packages/motor/test/reproducao-v1/` foram gravados antes de alterar o motor, com código idêntico a `cde6551` (`git diff cde6551 HEAD -- packages/motor packages/conteudo` vazio). Cobrem três formatos, quatro combinações de expansões e 2–4 jogadores. Guardam configurações, sementes, comandos completos e SHA-256 final. **Os 12 hashes continuam iguais**, após retirar somente os campos acrescentados pelo esquema 2 e restaurar o marcador de esquema 1. O README dessa pasta enumera cada hash.

A migração usa também um instantâneo genuíno do esquema 1, produzido pelo bundle preservado do motor anterior: turno 12, com Bando e Contratos. Conserva geografia, regras e RNG; atribui Mar Aberto e inicia estatísticas novas vazias, pois não há histórico anterior disponível no instantâneo.

O nível não altera regras nem comandos de reprodução, por isso fica em `meta.sala.assentos` do Durable Object. O catálogo D1 já persiste as opções de mapa em JSON; nenhuma migração SQL foi necessária. `nivelBot` é opcional para ler salas antigas. Só foram acrescentadas dependências entre pacotes internos (`bots` e `protocolo` passam a declarar `conteudo`), sem dependências externas.

A determinização amostra composição das mãos a partir das contagens, conserva cartas próprias e a quantidade pública de cartas/baralho e mantém todas as Relíquias desconhecidas em mãos/baralho, pois não são consumíveis. Os sorteios simulados são independentes da semente privada real. A mesma visão e o mesmo sorteio produzem a mesma decisão, mesmo quando os segredos reais dos rivais mudam.

## Verificação e medições

A comparação do normal com o fácil foi concluída com 128 sementes independentes, assentos alternados, três formatos e quatro combinações de módulos: **99/128 vitórias (77,34%; IC de Wilson 95%: 69,36–83,74%)**, todas encerradas. Um primeiro limite de 500 turnos truncava o índice 1032; a reprodução terminou no turno 728, com vitória do fácil. O ensaio completo foi repetido com limite 2.000, preservando todos os resultados e sem modificar a estratégia normal.

O primeiro orçamento difícil (uma amostra, uma rodada, três opções, doze passos) terminou com **73/128 vitórias**, sem vantagem estatística confirmada. A revisão demonstrou que o corte de passos podia comparar candidatos em turnos diferentes. A busca foi corrigida para exigir a mesma fronteira de turno e usar três amostras, duas rodadas e até sessenta passos. A nova validação independente, índices 2000–2127, passou: **87/128 vitórias (67,97%; IC de Wilson 95%: 59,46–75,43%)**, todas encerradas. O conjunto foi definido antes da execução e a estratégia permaneceu congelada. Os oito blocos de dezesseis partidas foram agregados sem omissões; intervalos de blocos isolados não substituem o intervalo global. O piloto de 16 partidas não faz parte dessa amostra.

O orçamento validado é **3 amostras, 2 rodadas, 3 opções, até 60 passos por opção/amostra e margem 0,25**. Ele também é o padrão do transporte local e da fábrica do bot: ampliar a busca local sem medir força adicional custava mais CPU sem benefício comprovado. Os limites continuam configuráveis por `criarBot({nivel, simulacao})`. O nível padrão do servidor permanece `normal`.

A paridade longa passou nos seis lotes: **5.000 partidas completas, 3.271.593 jogadas e 299.648 recusas**, sem divergências (1.660,9 s com outros ensaios concorrentes). Comando: `PARIDADE_PARTIDAS=5000 ./node_modules/.bin/vitest run packages/motor/test/paridade/lote-*.test.ts`. As 18 partidas adicionais com pedido de estilo sorteado também passaram, cobrindo seis resultados possíveis × três formatos.

A geografia compara 1.650 mapas com o legado; a preparação de quatro jogadores foi conferida em outros 360 casos. Os 12 hashes v1 permanecem idênticos. `npm run build:web` passou, com o motor/bots locais em Web Worker. Chromium/e2e não foi executado, conforme a restrição da tarefa.

A medição isolada de 50 decisões por nível, em Node 24.21.0/darwin arm64, apresentou:

| Nível | CPU média | CPU p95 | CPU máxima |
|---|---:|---:|---:|
| Fácil | 0,079 ms | 0,288 ms | 0,357 ms |
| Normal | 0,098 ms | 0,220 ms | 0,410 ms |
| Difícil | 508,978 ms | 872,423 ms | 921,025 ms |

**O difícil não cabe no limite de aproximadamente 10 ms de CPU por pedido.** O padrão do servidor é normal; escolher difícil mantém a busca medida e seu custo, sem reduzir a qualidade silenciosamente. O tempo de parede do difícil foi 515,371 ms em média e 879,092 ms no p95. O corpus contém estados de quatro jogadores, mapas pequeno/grande e sem expansões. Mede somente `decidir`, não a requisição inteira nem a CPU real da Cloudflare. Reprodução: `npm run medir:cpu --workspace @vivelas/bots`; força: `CONFRONTO_BOTS=normal INICIO_BOTS=1000 PARTIDAS_BOTS=128 npm run medir:forca --workspace @vivelas/bots` e o mesmo com `CONFRONTO_BOTS=dificil INICIO_BOTS=2000`.

**`npm run verificar` passou inteiro:** formatação, tipos e lint; 426 testes dos pacotes/cliente, 3 de imagens, 40 do servidor e 19 herdados — **488 aprovados, zero falhas**. Os dois testes optativos de CPU/força ficam ignorados nessa execução e foram executados separadamente. A paridade padrão incluiu **300 partidas completas, 195.438 jogadas e 17.890 recusas**, além das 18 partidas sorteadas. Os testes de força anteriores do normal continuam passando: 40/40 vitórias no ensaio de qualidade e mediana de 78,5 turnos contra 79,5 do bot herdado.

Nenhum commit foi criado; legado, `classico-v1.ts` e arquivos protegidos de infraestrutura permanecem intocados.

## Achados do legado

“Ilhas Irmãs” e “Passagem” usam cotas iguais para o crescimento das ilhas, mas não garantem tamanhos finais iguais: falta de espaço e redistribuição de terra podem produzir diferenças. A paridade conserva esse comportamento; exemplos executáveis estão em `achados-do-legado.md`. Transformar a igualdade em garantia exigiria decisão de regra e nova versão de dados/geração.

O histórico registra pontos visíveis ao encerrar cada turno. A jogada que vence encerra a partida antes de outro `encerrarTurno`; a tela do gráfico deve usar também os pontos finais da visão, caso queira desenhar o instante da vitória. Relíquias não aparecem retroativamente no histórico.

## Pendências de tela

| Pendência | Dados a consumir | Disponibilidade após T5 |
|---|---|---|
| Prévia do mapa com código | Configuração, `sementeMapa`, estilo e geografia | Parcial: motor tem semente pública e geografia; transporte ainda omite sementes. Código compartilhável e prévia antes do início não têm contrato de tela/servidor. |
| Escolha de estilo | `mapa.opcoes.estilo` com seis IDs ou `sorteado`; textos do cliente | Pronto no motor, protocolo e transporte local; UI usa sorteado. |
| Escolha de nível por bot | `preencherBots.nivel`, `configurarBot { assento, nivel }`, `AssentoPublico.nivelBot`, `ConfigLocal.niveisBots` | Pronto no protocolo/DO/local; UI usa normal. Ver limite de CPU do difícil nas medições. |
| Estatística dos dados | `visao.modulos.estatisticas.rolagens`, posições das somas 2–12 | Pronto e público. |
| Resumo final com gráfico de pontos | `historicoPontos`, ordem dos jogadores, `pontosFinais`, resultado de fim | Pronto. Histórico conserva pontos visíveis; pontos finais incluem Relíquias quando há vitória. Encerramento da sala por ausência usa pontos públicos, pois não põe o motor em `fim`. |
| Resumo dos jogadores no mapa | `visao.jogadores`, construções/ligações; nomes, cores e brasões da sala | Pronto, com segredos redigidos por assento. |
| Desfazer a última construção local | Registro/snapshot local anterior e contrato de desfazer | Não implementado; não há comando legal de desfazer nem pilha de desfazer no transporte local. |

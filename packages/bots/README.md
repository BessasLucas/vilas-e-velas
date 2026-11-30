# Bots

`criarBot({ nivel, simulacao })` conserva a interface `decidir(visao, acoes, sorteio)`.
O nível omitido é `normal`; `facil` usa a estratégia normal em dois terços das
chamadas e sorteia ação/alvos legais no terço restante. O sorteio sempre pertence
ao chamador. O bot não recebe `Estado`, RNG do jogo nem mãos de outros jogadores.

`dificil` conserva a escolha normal como referência e só troca por uma alternativa
cuja avaliação média supera essa referência pela `margem`. A busca recebe apenas
visões por meio de `simularVisao`, reconstrói recursos/cartas compatíveis com os
totais públicos e joga o horizonte com bots normais. A mesma visão, ações,
configuração e sequência de sorteio produzem a mesma decisão. Cada candidato usa
as mesmas sementes de amostragem, para reduzir ruído na comparação.

Também preserva recursos para uma compra próxima durante o descarte, evita
negociar com líderes na metade final e prioriza líderes entre os candidatos de
bloqueio. Números de custos vêm da versão de conteúdo da própria partida.

| Preset                              | Amostras | Rodadas | Opções, incluindo normal | Máximo de passos por opção/amostra | Margem |
| ----------------------------------- | -------: | ------: | -----------------------: | ---------------------------------: | -----: |
| `ORCAMENTO_SERVIDOR`                |        3 |       2 |                        3 |                                 60 |   0,25 |
| `ORCAMENTO_LOCAL` (padrão da busca) |        3 |       2 |                        3 |                                 60 |   0,25 |

São limites determinísticos de trabalho, não prazos de CPU. O horizonte termina
na primeira condição: vitória, número de rodadas ou máximo de passos. Se algum
candidato esgota os passos antes do horizonte de turnos, a comparação inteira
é inconclusiva e conserva a referência normal; isso evita premiar um ramo que
ainda não sofreu a mesma oportunidade de jogo dos adversários. Um limite
de uma opção conserva a referência normal na busca; as heurísticas de descarte
e recusa de troca com líder continuam ativas. Nenhum limite de tempo silenciosamente
converte o difícil em normal. O padrão do servidor continua sendo o nível normal.

O difícil **não cabe no orçamento de 10 ms** previsto para o servidor com o preset
medido. Ele só deve ser habilitado aceitando esse custo; reduzir trabalho exige
medir novamente a força, porque poucas amostras podem trocar uma decisão boa por
uma decisão pior.

## Reprodução das medições

```sh
npm run medir:cpu --workspace @vivelas/bots
CONFRONTO_BOTS=normal INICIO_BOTS=1000 PARTIDAS_BOTS=128 npm run medir:forca --workspace @vivelas/bots
CONFRONTO_BOTS=dificil INICIO_BOTS=2000 PARTIDAS_BOTS=128 npm run medir:forca --workspace @vivelas/bots
```

A medição de CPU usa `process.cpuUsage` em torno de `decidir`, sem incluir a
consulta de visão/ações ou aplicação na partida. Também publica tempo de parede,
p95 e máximo; esses tempos são afetados por outros processos. O corpus contém
50 decisões de quatro jogadores nos mapas pequeno e grande, ambos sem expansões.
É uma medição da estratégia, não de uma requisição completa ao Cloudflare. Os testes de força
usam dois jogadores, mapas pequeno/médio/grande, combinações de módulos e assentos
alternados, com sementes independentes por partida. `INICIO_BOTS` separa sementes
de exploração das de validação. O teste exige partidas concluídas e limite inferior
do intervalo de Wilson de 95% acima de 50% para cada confronto adjacente.

`CONFRONTO_BOTS=normal` ou `dificil` executa somente um confronto; `ORCAMENTO_BOTS=local`
seleciona o preset local. Esses ensaios longos são optativos; a suíte normal cobre
legalidade, compatibilidade do normal, determinismo, não interferência e contagens.

## Resultados finais em 30/11/2026

| Confronto             | Vitórias |   Taxa | Intervalo de Wilson de 95% | Índices   |
| --------------------- | -------: | -----: | -------------------------- | --------- |
| Normal contra fácil   | 99 / 128 | 77,34% | 69,36%–83,74%              | 1000–1127 |
| Difícil contra normal | 87 / 128 | 67,97% | 59,46%–75,43%              | 2000–2127 |

Todas as 256 partidas terminaram. O ensaio difícil usa exatamente o orçamento
padrão compartilhado entre servidor e local: 3 amostras, 2 rodadas, 3 opções,
60 passos e margem de 0,25. Os dois limites inferiores superam 50%.

A CPU final foi medida com os outros ensaios encerrados, usando o mesmo corpus
base descrito acima. Os resultados valem para ambos os presets, que são iguais:

| Nível   |  CPU média |    CPU p95 | CPU máxima | Parede média | Parede p95 |
| ------- | ---------: | ---------: | ---------: | -----------: | ---------: |
| Fácil   |   0,079 ms |   0,288 ms |   0,357 ms |     0,069 ms |   0,207 ms |
| Normal  |   0,098 ms |   0,220 ms |   0,410 ms |     0,084 ms |   0,204 ms |
| Difícil | 508,978 ms | 872,423 ms | 921,025 ms |   515,371 ms | 879,092 ms |

O maior tempo de parede do difícil foi 1.121,501 ms. O orçamento final preserva
a força medida, mas exige mais CPU que os 10 ms pretendidos para o servidor;
o nível normal permanece como padrão. A medição é local em Node e não certifica
a latência de uma requisição completa em produção.

## Primeira medição e revisão do horizonte em 30/11/2026

| Nível / orçamento                                                     | CPU média por decisão |      CPU p95 | Parede média |   Parede p95 |
| --------------------------------------------------------------------- | --------------------: | -----------: | -----------: | -----------: |
| Fácil (sorteio de 1/3)                                                |              0,084 ms |     0,238 ms |     0,076 ms |     0,216 ms |
| Normal                                                                |              0,097 ms |     0,226 ms |     0,087 ms |     0,214 ms |
| Difícil / servidor inicial (1 amostra, 1 rodada, 3 opções, 12 passos) |             52,206 ms |    83,930 ms |    69,478 ms |   169,365 ms |
| Difícil / local inicial (3 amostras, 2 rodadas, 5 opções, 100 passos) |            867,926 ms | 1.681,468 ms | 1.908,775 ms | 4.595,032 ms |

Execução em Node, com outras verificações do repositório concorrentes. O preset
local inicial ampliava a busca sem evidência de força adicional. O padrão local
passou a compartilhar o orçamento validado do servidor; limites maiores continuam
configuráveis explicitamente. A integração local executa a estratégia em Worker
para manter a interface responsiva. Os números não representam garantia de latência para estados tardios
ou outros dispositivos. O script atual também publica p95 e máximo de CPU para
permitir repetir a medição sem depender apenas do tempo de parede.

A primeira validação independente (índices 1000–1127) deu 99/128 vitórias do
normal contra o fácil e 73/128 do difícil inicial contra o normal. Este último
resultado foi inconclusivo: o intervalo de 95% cruza 50%. A partida 1032 foi
truncada pelo limite de 500 turnos; repetida sem alteração de estratégia, terminou
no turno 728 (normal × fácil) e 689 (difícil × normal). O limite do ensaio passou
a 2.000 turnos, mantendo todas as partidas e a exigência de encerramento.

A revisão amplia o horizonte para incluir o próximo turno do próprio bot e
recusa comparar ramos truncados em turnos diferentes. O teste `horizonte.test.ts`
demonstra o erro anterior: uma pontuação alta antes do mesmo horizonte podia
superar indevidamente a referência. A revisão foi validada em sementes separadas
(índices 2000–2127), sem ajuste durante o lote; os resultados iniciais permanecem
registrados acima.

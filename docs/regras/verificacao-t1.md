# Verificação da T1

Execuções em 30/11/2026, Node 24.21.0. O teste normal mantém pelo menos 300 partidas completas e a variante longa usa `PARIDADE_PARTIDAS=5000`.

| Execução | Partidas completas | Jogadas comparadas | Recusas comparadas | Tempo de parede |
|---|---:|---:|---:|---:|
| Normal, dentro de `npm run verificar` | 300 | 169.650 | 15.562 | 48,96 s para toda a suíte nova |
| Longa, seis lotes de paridade | 5.000 | 2.828.256 | 259.403 | 583,22 s |

Os dois resultados incluem os três formatos, 2–4 jogadores e as quatro combinações de expansões. A longa inclui as sementes da normal; não são 5.300 partidas distintas. Todos os 5.000 índices da longa foram conferidos, sem repetição nem ausência. Todas chegaram a `fim`, com vencedor; nenhuma foi encerrada pelo limite de segurança. A maior durou 385 turnos.

`npm run verificar` terminou com código zero: tipos, lint, **133 testes novos em 25 arquivos** e **12 testes herdados**. A paridade de geografia comparou **900 mapas completos**, incluindo restauração de sua representação compacta após JSON. A revisão final não deixou achados pendentes.

## Desempenho

O cronômetro envolve apenas `aplicar`, deixando fora escolha da jogada, consulta, tradução e comparação do oráculo. Em partidas reais com mapa grande e quatro jogadores:

- Normal: 17.800 comandos, média **0,428 ms**.
- Longa: 313.816 comandos, média **0,316 ms**.

As medições cobrem redes desenvolvidas, construções, cartas e expansões. São inferiores à meta de aproximadamente 2 ms. A suíte normal foi executada com a longa também em andamento. O microbenchmark independente de comandos padrão mediu aproximadamente 0,236 ms; ele tem redes menos desenvolvidas e não substitui a medição acima.

A geografia compacta ocupou aproximadamente 665, 862 e 1.212 bytes nos três formatos medidos; uma partida em andamento do microbenchmark ficou em cerca de 5,4 KB. O estado não guarda a topologia completa nem texto de registro. Não há cache global.

## Escopo e decisões

Implementação e testes em `packages/motor` e `packages/conteudo`; vínculo interno de dependência no manifesto, referência TypeScript e lockfile; documentação em `docs/regras`. Nenhuma dependência externa de produção foi adicionada. Código herdado, `apps`, infraestrutura, contrato e arquitetura permaneceram sem alterações. Não houve commit, push nem mudança de branch.

O [desenho dos módulos e decisões do contrato](motor-t1.md), o [catálogo dos 45 eventos](eventos.md), os [desvios D1–D8](desvios-do-legado.md) e os [achados preservados do legado](achados-do-legado.md) completam a entrega. As dúvidas de regra dos achados permanecem para os donos do jogo; sua implementação conserva o comportamento antigo.

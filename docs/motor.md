# Contrato do motor

`packages/motor` é a única implementação das regras do Vilas e Velas. Servidor, cliente e bots dependem dele. Este documento fixa o que o motor promete; a forma interna é livre desde que as promessas e os testes da última seção se mantenham.

## Promessas

1. **Puro.** Nenhuma função exportada altera seus argumentos nem lê estado global. Proibido no pacote: DOM, `Date`, `Math.random`, `crypto`, rede, sistema de arquivos, `process`.
2. **Determinístico.** `criarPartida(config, sementes)` seguido da mesma sequência de comandos produz sempre o mesmo estado e os mesmos eventos, em qualquer máquina.
3. **Serializável.** `Estado`, `Comando`, `Evento` e `Visao` são JSON puro: sem `Map`, `Set`, funções, classes, `undefined`, `NaN` ou referências cíclicas. `JSON.parse(JSON.stringify(x))` devolve um valor equivalente.
4. **Fechado.** Toda mudança de estado acontece por `aplicar`. Todo comando inválido devolve um erro com código; nenhum lança exceção por causa de entrada do jogador, por mais malformada que seja.
5. **Completo e correto nas ações.** Todo comando listado por `acoesLegais` é aceito por `aplicar`. Todo comando aceito por `aplicar` está coberto por alguma entrada de `acoesLegais`.
6. **Sem texto para o jogador.** Eventos e erros carregam códigos e parâmetros. Frases ficam no cliente.
7. **Sem vazamento.** `visao(estado, observador)` não contém nada que o observador não possa saber, inclusive o estado do gerador aleatório, a ordem do baralho e as mãos dos rivais.

## API pública

```ts
criarPartida(config: ConfigPartida, sementes: Sementes): Estado
aplicar(estado: Estado, comando: Comando): Resultado
acoesLegais(estado: Estado, jogador: IdJogador): AcaoLegal[]
visao(estado: Estado, observador: IdJogador | null): Visao      // null = espectador
eventosVisiveis(eventos: Evento[], observador: IdJogador | null): EventoVisivel[]
pendencias(estado: Estado): Pendencia[]                           // quem deve agir agora
acaoPadrao(estado: Estado, jogador: IdJogador): Comando | null    // devolve { tipo: 'padrao' } se o jogador tem pendência
migrar(estadoAntigo: unknown): Estado                             // entre versões do esquema
```

```ts
type Resultado =
  | { ok: true; estado: Estado; eventos: Evento[] }
  | { ok: false; erro: { codigo: CodigoErro; params?: Record<string, Json> } };

interface ConfigPartida {
  regras: { id: string; versao: number; modulos: string[]; opcoes?: Record<string, Json> };
  mapa: { id: string; opcoes?: Record<string, Json> };   // formato gerado ou cenário fixo
  jogadores: { id: IdJogador; bot?: boolean }[];          // nomes e cores não são assunto do motor
}

interface Sementes { mapa: number; jogo: number }          // inteiros de 32 bits sem sinal
```

- `Sementes.mapa` gera só a geografia. Pode ser pública: permite compartilhar e repetir um mapa.
- `Sementes.jogo` alimenta tudo o que é segredo ou sorte durante a partida: baralho, dados, roubos, dado de evento, contratos. Nunca sai do servidor.
- O estado guarda o gerador como dado (`estado.rng`), avançado a cada sorteio.

### Edições, estilos e esquema 2

`resolverRegrasAtuais('classico')`, em `@vivelas/conteudo`, é a única resolução da edição para partidas novas: hoje devolve o conjunto completo da versão 4. Partidas salvas continuam usando `resolverRegras({id, versao})`. As versões 1, 2 e 3 permanecem publicadas e seus arquivos não mudaram. A versão 4 repete a 3 e acrescenta `qualidadeMapa`: o gerador sorteia até 40 arquipélagos seguidos no mesmo gerador e fica com o primeiro que tenha o mínimo de pontos bons do formato (5, 6 e 9), ou com o melhor. Ponto bom é o vértice que toca três terrenos produtivos de recursos diferentes, com soma de chances nos dados de pelo menos 10 em 36. Na versão 4 a Cordilheira cresce com expoente de fronteira 1, em faixas largas; o número de ilhas e ilhotas não muda, e mapas salvos continuam válidos. A versão 3 repete a 2 e liga `preparacao.sorteioOrdem`: ao criar a partida, cada jogador rola os dados com o gerador privado; a maior soma começa, e os empatados no topo rolam de novo. A fundação em cobra, o primeiro turno e o fechamento de rodada seguem a mesa a partir do vencedor. O resultado fica, público, em `modulos.preparacao.sorteio` e sai no evento `ordemSorteada`. Na versão 2, as pesquisas custam:

| Tecnologia | Custo da versão 2 |
|---|---|
| Engenharia | 2 Pedra, 3 Barro |
| Abrigos | 2 Barro, 2 Feno, 1 Ovelha |
| Mercado | 2 Pedra, 3 Madeira |
| Batedores | 3 Feno, 2 Pedra |

O formato permanece em `mapa.id` (`pequeno`, `medio`, `grande`). `mapa.opcoes.estilo` aceita `marAberto`, `terraFirme`, `ilhasIrmas`, `cordilheira`, `passagem`, `sertao` ou `sorteado`. Os parâmetros dos seis estilos estão em `packages/conteudo/src/mapas/estilos-v1.ts`, sem nomes de apresentação. O sorteio mistura somente a semente pública, com o mesmo algoritmo do legado, sem consumir o gerador da geografia ou o privado. Depois da criação, `estado.mapa.opcoes.estilo` e `estado.geografia.estilo` contêm o ID resolvido; a visão também os publica. Estilo omitido em regras v1 significa `marAberto`; em v2 significa `sorteado`.

Novas partidas usam `versaoEsquema: 3`, que acrescenta `modulos.preparacao.sorteio` (`null` nas edições que não sorteiam). A migração do esquema 2 para o 3 grava `sorteio: null`, pois toda partida salva antes dele é de uma edição sem sorteio; não toca em mais nada. `migrar` valida primeiro o instantâneo do esquema 1, conserva sua edição de regras e acrescenta `marAberto` como estilo. Não regenera a geografia nem altera peças, fase, recursos, cartas, RNG ou sequência de eventos. Os contadores novos começam vazios, pois o instantâneo antigo não permite recuperar rolagens nem pontos de turnos anteriores. Migrar um esquema 2 é identidade de valor, com cópia isolada. Um instantâneo real produzido pelo motor anterior (`cde6551`) demonstra a migração e a continuidade de comandos.

### Estatísticas e segredo

`modulos.estatisticas` mantém os contadores privados por jogador (`produzido`, `gasto`, `despejado`) e dois registros públicos: `rolagens`, com onze posições correspondentes às somas 2 a 12, e `historicoPontos`, uma linha por turno encerrado na ordem de `estado.jogadores`. A contagem avança exatamente uma vez por comando `rolar` aceito. A linha de pontos é registrada antes de passar a vez, usando somente pontos visíveis; não inclui Relíquias nem totais privados.

Toda visão, inclusive a do espectador, recebe esses dois registros públicos. Os contadores individuais continuam restritos ao próprio jogador, inclusive no encerramento. Comandos recusados não alteram nenhuma estatística. Em partidas migradas, os novos registros cobrem somente o período posterior à migração.

### Simulações por visão

`simularVisao(vista, comando, {semente, rodadas, maximoPassos}, decidir)` permite aos bots comparar futuros hipotéticos sem receber o estado autoritativo. O comando inicial pode ser `null`; a resposta contém `{visao, acoes, passos, comandoAceito}` para o observador original. O decisor recebe apenas `(vista, acoes, sorteio)` do jogador hipotético da vez.

O motor reconstrói recursos, cartas e baralho desconhecidos por amostragem a partir das contagens públicas e restrições visíveis de trocas. Sorteia novamente os futuros com a semente exclusiva da simulação. A entrada não é alterada, o resultado não expõe o estado reconstruído e nenhuma amostra lê mãos, baralho ou RNG reais. As decisões da simulação continuam passando por `acoesLegais` e `aplicar`.

### Comando

```ts
interface Comando { jogador: IdJogador; tipo: string; [parametro: string]: Json }
```

Parâmetros nomeados, nunca posicionais. Exemplos: `{ jogador: 0, tipo: 'construirLigacao', aresta: '2_4|3_5', peca: 'barco' }`, `{ jogador: 1, tipo: 'descartar', recursos: { madeira: 2, feno: 1 } }`.

O motor valida formato e regra. O servidor só confere que `comando.jogador` é o assento autenticado.

O comando `padrao` é a jogada de quem não respondeu a tempo. Ele não carrega parâmetros: o motor escolhe a ação mínima para a pendência do jogador e faz os sorteios necessários com o gerador da partida, dentro de `aplicar`. Assim `acaoPadrao` continua sendo uma consulta pura.

`criarPartida` não devolve eventos. O evento `preparacaoIniciada` sai junto com o primeiro comando aceito, de modo que a sequência de eventos começa em zero sem guardar histórico no estado.

### Evento

```ts
interface Evento {
  n: number;                    // sequência dentro da partida, começa em 0
  tipo: string;                 // 'dadosRolados', 'recursosProduzidos', 'casaFundada', ...
  turno: number;
  autor: IdJogador | null;      // null para efeitos do sistema
  dados: Record<string, Json>;  // versão completa
  visivel: 'todos' | IdJogador[];
  publico?: Record<string, Json>; // o que os demais veem quando `visivel` é restrito
}
```

Exemplo: um roubo gera um evento com `dados: { de, para, recurso }` visível só aos dois envolvidos, e `publico: { de, para }` para o resto da mesa. Os eventos bastam para o cliente animar e narrar a jogada sem comparar estados.

### Ação legal

```ts
interface AcaoLegal {
  tipo: string;                         // mesmo nome do comando
  alvos?: Record<string, Json[]>;       // valores aceitos por parâmetro, quando enumeráveis
  custo?: Recursos;                     // o que será pago
  pagavel?: boolean;                    // false = regra permite, falta recurso
  motivo?: CodigoErro;                  // por que não está disponível agora, quando útil à tela
  limites?: Record<string, Json>;       // restrições de parâmetros não enumeráveis (ver abaixo)
}
```

Cada entrada cobre o produto cartesiano dos seus `alvos`. Pares dependentes (origem e destino de um Barco ou de uma Sentinela) vêm em entradas separadas por origem. Duas ações têm parâmetros que não dá para enumerar e usam `limites`: `descartar` (`quantidade` exata e `maximos` por recurso) e `proporTroca` (`ofertaMaxima`, `pedidoMaximo`, `semSobreposicao`). O catálogo completo está em `docs/regras/motor-t1.md`.

A lista inclui as ações do jogador fora da vez (descartar, responder troca). Ações que a regra permitiria mas o jogador não pode pagar aparecem com `pagavel: false`, para a tela mostrar o que falta. Só entradas sem `pagavel: false` e sem `motivo` contam para a promessa 5.

## Estrutura interna esperada

O núcleo conhece: estado, despacho de comandos, eventos, gerador aleatório, topologia do tabuleiro (hexágonos, vértices, arestas), máquina de fases e um barramento de ganchos. Todo o resto vem de módulos.

```ts
interface Modulo {
  id: string;                         // 'base', 'bando', 'contratos'
  versao: number;
  requer?: string[];
  definicoes: object;                 // dados: custos, limites, cartas, tecnologias, pontos
  estadoInicial?(ctx): object;        // fatia própria em estado.modulos[id]
  comandos?: Record<string, { validar(ctx, comando): Erro | null; executar(ctx, comando): void }>;
  ganchos?: Partial<Ganchos>;         // aoRolar, aposProduzir, aoEncerrarTurno, aoFecharRodada, pontuar, ...
  acoesLegais?(ctx, jogador): AcaoLegal[];
  visao?(fatia, observador): object;
}
```

- Números de regra (custos, quantidades, limites, pontos, probabilidades) ficam em `definicoes`, em `packages/conteudo`, nunca soltos no código.
- O jogo-base também é feito de módulos. Não existe caminho especial para ele.
- Um conjunto de regras em `packages/conteudo` é `{ id, versao, modulos: [...], definicoes }`. Mudou regra ou número, publica-se uma versão nova; a anterior fica no registro.
- A quantidade de jogadores vem do conjunto de regras (`minJogadores`, `maxJogadores`), não do núcleo.
- Formatos de mapa são dados em `packages/conteudo/mapas`: parâmetros de um gerador ou um cenário desenhado à mão. O núcleo recebe a geografia pronta.

## Vocabulário

O motor novo usa os nomes do jogo. Correspondência com o código herdado:

| Conceito | Motor novo | Herdado |
|---|---|---|
| Recursos | `pedra`, `barro`, `feno`, `madeira`, `ovelha`, `ouro` | `concreto`, `minerio`, `cereal`, `flora`, `comida`, `ouro` |
| Terrenos | `pedreira`, `barreiro`, `campina`, `floresta`, `pasto`, `garimpo`, `deserto` | tipo do setor igual ao recurso; `vazio` |
| Hexágono de terra / de mar | `terreno` / `mar` | `setor` / `mar` |
| Construções | `casa`, `cabecote`, `bastiao` | `posto` (nível 1), `cidadela` (2), `bastiao` (3) |
| Ligações | `rota`, `barco` | `rota`, `nave` |
| Porto de troca | `entreposto` | `entreposto` |
| Peça que bloqueia | `cavalaria` | `anomalia`, `tempestade` |
| Tecnologias | `engenharia`, `abrigos`, `mercado`, `batedores` | `propulsao`, `escudos`, `mercado`, `sondas` |
| Cartas | `safraExtra`, `ventoForte`, `pedagio`, `pepita`, `mutirao`, `reliquia` | `pulso`, `desvio`, `contrabando`, `veio`, `fantasma`, `reliquia` |
| Módulos | `bando`, `contratos` | `enxame`, `contratos` |
| Estilos de arquipélago | `marAberto`, `terraFirme`, `ilhasIrmas`, `cordilheira`, `passagem`, `sertao` | `classico`, `continente`, `irmas`, `cordilheira`, `passagem`, `sertao` |
| Fases | `preparacao`, `rolar`, `descartar`, `cavalaria`, `roubar`, `escolher`, `acoes`, `safra`, `troca`, `fim` | `preparacao`, `rolar`, `descartar`, `anomalia`, `roubar`, `escolher`, `acoes`, `pulso`, `troca`, `fim` |

Identificadores em português sem acento, `camelCase` em código e nos tipos de comando e evento.

## Paridade com o motor herdado

Enquanto o código herdado existir, `js/regras.js` e `js/tabuleiro.js` são o oráculo.

- Um teste de paridade joga partidas completas da v2 com jogadas legais sorteadas, aplicando cada jogada nos dois motores e comparando o estado traduzido pela tabela acima depois de cada uma. Cobre os seis estilos, os três formatos de mapa, de 2 a 4 jogadores e as quatro combinações de Bando e Contratos. O arnês passa o estilo explicitamente ao oráculo, evitando o sorteio implícito que foi acrescentado ao legado. Rolagens e histórico de pontos entram na comparação.
- Para comparar, o motor novo usa o mesmo gerador (mulberry32) e consome os sorteios na mesma ordem que o herdado. O arnês de teste pode preparar o motor herdado para as duas sementes (reembaralhar o baralho e trocar `jogo.rng`, como `online/motor.cjs` já faz), mas não pode alterar os arquivos herdados.
- Toda diferença intencional de comportamento entra em `docs/regras/desvios-do-legado.md` com o motivo, e o teste de paridade trata aquele caso explicitamente. Diferença não listada é bug.
- As reproduções da v1 foram gravadas antes da alteração do motor, com configuração, sementes, comandos e SHA-256 do estado anterior. Sua conferência remove somente os campos acrescentados pelo esquema 2; não usa o legado atualizado como oráculo de custos v1.
- A geografia compara 1.650 mapas completos: preserva as 300 sementes por formato de Mar Aberto e acrescenta cinquenta sementes por formato para cada um dos outros cinco estilos, inclusive IDs, coordenadas, mares e entrepostos. Testa separação e conectividade das ilhas, recursos das ilhotas, quantidades, costas e a faixa de Deserto do Sertão. Preferências de tamanho e forma não viram garantias adicionais: limitações preservadas estão em `docs/regras/achados-do-legado.md`.
- `preparacao-estilos.test.ts` completa a fundação de quatro jogadores em 360 mapas (seis estilos × três formatos × vinte sementes). Confere todos os alvos oferecidos em cada etapa, recusa comandos em ilhotas e vértices que só tocam Deserto, e exige ordem em cobra, duas Casas e duas ligações por jogador e recursos produtivos na segunda Casa.
- A execução normal contém 300 partidas dos lotes com estilos explícitos e mais 18 partidas com `mapa.opcoes.estilo: 'sorteado'`, cobrindo os seis resultados possíveis nos três formatos. `PARIDADE_PARTIDAS=5000` amplia os lotes para a variante longa.

## Testes obrigatórios

1. Paridade (acima), com pelo menos 300 partidas completas na execução normal e uma variante longa por variável de ambiente.
2. Propriedade das ações: em estados alcançados por jogo aleatório, tudo o que `acoesLegais` lista é aceito; comandos gerados ao acaso fora da lista são recusados com erro, sem exceção.
3. Determinismo: repetir a mesma partida a partir de config, sementes e comandos dá estado e eventos idênticos.
4. Serialização: o estado passa por JSON depois de cada jogada sem mudar o resultado das jogadas seguintes.
5. Visão: para cada observador, a visão não contém mão, cartas nem contadores privados de outro jogador, nem `rng`, nem a ordem do baralho.
6. Progresso: partidas jogadas só com `acaoPadrao` e jogadas legais aleatórias sempre chegam a `fim` ou a um limite alto de turnos sem ficar sem ação legal para quem está em `pendencias`.
7. Fronteira: um teste falha se algum arquivo de `packages/motor` importar de `apps/` ou usar uma das APIs proibidas.
8. Regras de exemplo: casos nomeados e legíveis para cada regra do jogo (um arquivo por tema), servindo de documentação executável.

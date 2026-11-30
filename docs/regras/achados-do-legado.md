# Comportamentos do legado preservados

Estes casos foram executados contra os arquivos herdados sem alterações. São dúvidas de regra para os donos do jogo; não são desvios autorizados e o motor novo mantém o resultado existente.

## Bando sem Cabeçote mantém Sentinelas ativas

Caso mínimo: mapa pequeno, semente 1, dois jogadores, módulo Bando; nenhuma construção com nível 2 ou 3. Coloque uma Sentinela ativa, deixe o avanço em 5 e role uma face de Bando. O ataque tem força 0 e recua, zera o avanço, não incrementa o contador de ataques e **não desativa** a Sentinela. O retorno antecipado ocorre antes da desativação final, embora o comentário geral diga que todas ficam inativas depois do ataque.

Código de referência: `ataqueDoBando` em `js/regras.js`. O teste nomeado da expansão mantém esse resultado.

## Mover Sentinela não cobra recurso

Caso mínimo: mapa pequeno, semente 1, dois jogadores, módulo Bando; fase de ações, turno 2, jogador 0 sem nenhum recurso. Uma Rota própria liga `-2_-4` a `-2_-2`; há uma Sentinela própria ativa desde o turno 1 na origem, e o destino está livre. Mover a Sentinela é aceito; ela fica inativa no destino e a mão continua vazia.

Código de referência: `moverSentinela` em `js/regras.js`. O comentário diz que mover custa a ativação, mas a execução só consome o estado ativo da peça, sem chamar pagamento. Isso pode ser uma descrição imprecisa, em vez de um erro de regra; T1 não acrescenta custo.

## Resposta de troca pode ser revista

Caso mínimo: jogador 0 oferece 1 Madeira por 1 Pedra e jogador 1 tem a Pedra. O jogador 1 responde aceitando e, antes do fechamento, responde recusando. As duas chamadas são aceitas; a última resposta vale. O mesmo funciona para recusar e depois aceitar, desde que haja recursos no segundo momento.

Código de referência: `responderTroca` em `js/regras.js`. O motor novo preserva respostas revisáveis; `pendencias` só exige resposta de quem ainda está pendente. Os donos podem confirmar se essa revisão é desejada antes de qualquer mudança de versão.

## Casos já explicitamente exigidos pela tarefa

Também permanecem: Cabeçote derrubado pode superar o limite de Casas; Batedores não concede recurso em uma rolagem 7; após 400 tentativas o gerador aceita números fortes vizinhos ou em Garimpo. Esses três comportamentos não foram tratados como desvios.

## T5: ilhas com cotas iguais podem terminar de tamanhos diferentes

Ilhas Irmãs e Passagem atribuem o mesmo peso às ilhas principais. A primeira fase do crescimento respeita essas cotas; se uma ilha ficar bloqueada, a segunda fase permite que outras excedam sua cota para completar a quantidade de terra. Portanto, “iguais” descreve o planejamento e não garante o mesmo tamanho final.

Casos mínimos preservados: formato médio, Ilhas Irmãs, semente 1; formato médio, Passagem, semente 0. Em ambos, a diferença entre a maior e a menor ilha principal supera um hexágono. O teste nomeado em `packages/motor/test/paridade/geografia.test.ts` compara o mapa inteiro com o oráculo e registra essa limitação; não corrige o mapa nem muda o consumo do gerador.

Uma sondagem adicional de 300 sementes por estilo/formato encontrou diferenças acima de um hexágono em 66 mapas médios e 25 grandes de Ilhas Irmãs, e em 90 mapas médios e oito grandes de Passagem. Nos 5.400 mapas sondados não houve falta de terra, ilhota com tamanho diferente de dois ou falta de entrepostos. Esses números descrevem a amostra; o algoritmo ainda conserva os limites de tentativas publicados.

## T5: formas e posição das ilhotas são preferências de crescimento

Cordilheira favorece células com menos vizinhos próprios; não impõe uma razão máxima entre largura e comprimento. Terra Firme e Sertão aumentam o peso da ilha de índice zero. Passagem inverte a ordem das sementes por distância ao centro; isso coloca as sementes das ilhotas mais perto do centro, mas não garante uma ordem geométrica de todas as células depois do crescimento. A separação por mar entre ilhas continua garantida pelo teste de fronteira de cada célula.

Sertão escolhe uma direção e um ponto da ilha de índice zero, avança em linha enquanto possível e depois dobra para um vizinho livre da faixa. A faixa de Deserto é contígua nos mapas comparados, mas não há uma condição de alcançar duas costas: “atravessar a ilha” não é uma garantia adicional. O motor novo preserva essas escolhas e as mesmas tentativas de números fortes do gerador clássico.

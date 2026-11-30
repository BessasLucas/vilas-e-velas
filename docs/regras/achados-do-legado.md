# Comportamentos do legado preservados em T1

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

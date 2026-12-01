# Eventos do motor — esquema 1

O catálogo de tipos está em `packages/motor/src/eventos.ts`. `DadosPorEvento` associa cada nome aos seus parâmetros; `Evento` é uma união discriminada por `tipo`. Um `switch (evento.tipo)` estreita `evento.dados`. O emissor genérico verifica os produtores durante a compilação, incluindo o formato da projeção pública.

Todos os eventos têm `n`, `tipo`, `turno`, `autor`, `dados` e `visivel`. A sequência começa em zero no primeiro comando aceito, com `preparacaoIniciada`; comandos recusados não consomem números. O motor devolve os eventos da jogada e guarda apenas o próximo número. Não guarda frases nem uma lista de eventos no estado.

Nas tabelas, **jogador** significa o autor do comando e **sistema** significa `autor: null`. Os campos `jogador`, `de`, `para`, `anterior`, `proximo`, `deslocada` e os integrantes de listas de jogadores são ids, nunca nomes ou cores. `ouro` nos pagamentos é a quantidade usada para completar o custo. `ganhos` e `resultado.partes` seguem a ordem de `estado.jogadores`.

## Preparação, produção, construção e turnos

| Evento | Dados | Autor | Visibilidade |
|---|---|---|---|
| `preparacaoIniciada` | `casas`, `ordem` | sistema | todos |
| `ordemSorteada` | `rodadas` (cada uma com `jogador` e `dados`), `primeiro`; só nas edições que sorteiam a ordem, logo depois de `preparacaoIniciada` | sistema | todos |
| `casaFundada` | `jogador`, `vertice`, `preparacao`; na preparação: `ganhos`; depois: `ouro`, `pioneiro`, `ilha` | jogador | todos |
| `ligacaoConstruida` | `jogador`, `aresta`, `peca`, `preparacao`; fora da preparação: `gratis`, `ouro` | jogador | todos |
| `partidaIniciada` | `jogador` que começa | sistema | todos |
| `dadosRolados` | `jogador`, `dados`, `soma` | jogador | todos |
| `recursosProduzidos` | `terrenos`, `ganhos` | sistema | todos |
| `descartesExigidos` | `descartes`: id → quantidade | sistema | todos |
| `escolhaConcedida` | `jogador`, `quantidade` | sistema | todos |
| `turnoEncerrado` | `jogador`, `proximo` | jogador | todos |
| `barcoMovido` | `jogador`, `origem`, `destino` | jogador | todos |
| `cabecoteErguido` | `jogador`, `vertice`, `ouro` | jogador | todos |
| `tecnologiaPesquisada` | `jogador`, `tecnologia`, `ouro` | jogador | todos |
| `tituloRedeAlterado` | `anterior`, `jogador`, `pontos`; `jogador: null` significa perda do título sem novo dono | sistema | todos |
| `partidaVencida` | `jogador`, `pontos` totais revelados | sistema | todos |

## Cavalaria, comércio e cartas

| Evento | Dados completos | Autor | Visibilidade e dados públicos |
|---|---|---|---|
| `recursosDescartados` | `jogador`, `recursos`, `quantidade` | jogador | só quem descartou; demais: `jogador`, `quantidade` |
| `cavalariaMovida` | `jogador`, `terreno` | jogador | todos |
| `recursoRoubado` | `de`, `para`, `recurso` | jogador | só os envolvidos; demais: `de`, `para` |
| `recursoEscolhido` | `jogador`, `recurso` | jogador | todos |
| `trocaBancoRealizada` | `jogador`, `dar`, `receber`, `taxa` | jogador | todos |
| `trocaProposta` | `jogador`, `oferta`, `pedido` | jogador | todos |
| `trocaRespondida` | `jogador`, `aceita` | jogador que respondeu | todos |
| `trocaConcluida` | `jogador`, `parceiro`, `oferta`, `pedido` | jogador | todos |
| `trocaCancelada` | `jogador` | jogador | todos |
| `cartaComprada` | `jogador`, `carta`, `ouro` | jogador | só quem comprou; demais: `jogador`, `ouro` |
| `cartaJogada` | `jogador`, `carta` | jogador | todos |
| `pedagioCobrado` | `de`, `para`, `recurso` | jogador | só os envolvidos em cada transferência; demais: `de`, `para` |
| `pedagioConcluido` | `jogador`, `alvos` | jogador | todos |
| `ouroRecebido` | `jogador`, `quantidade`, `origem: 'pepita'` | jogador | todos |
| `ligacoesConcedidas` | `jogador`, `quantidade` | jogador | todos |
| `safraRealizada` | `jogador`, `terreno`, `ganhos` | jogador | todos |

## Bando e Contratos

| Evento | Dados completos | Autor | Visibilidade e dados públicos |
|---|---|---|---|
| `cartaConcedida` | `jogador`, `carta`, `origem: 'bando'` | sistema | só quem recebeu; demais: `jogador`, `origem` |
| `dadoEventoRolado` | `face` | sistema | todos |
| `bandoAvancou` | `passo`, `limite` | sistema | todos |
| `bandoRecuou` | `resultado` do ataque sem cidades | sistema | todos |
| `bandoAtacou` | `resultado`, `desativadas`: ids dos vértices das Sentinelas | sistema | todos |
| `sinalResolvido` | `face`, `vermelho`, `premiados`, `sentinelasAtivadas`, `premio` | sistema | todos |
| `sentinelaRecrutada` | `jogador`, `vertice`, `nivel`, `ouro` | jogador | todos |
| `sentinelaAtivada` | `jogador`, `vertice`, `ouro` | jogador | todos |
| `sentinelaPromovida` | `jogador`, `vertice`, `nivel`, `ouro` | jogador | todos |
| `sentinelaMovida` | `jogador`, `origem`, `destino`, `deslocada`, `refugio`; valores nulos representam ausência de rival ou de refúgio | jogador | todos |
| `cavalariaExpulsa` | `jogador`, `vertice` da Sentinela | jogador | todos |
| `bastiaoErguido` | `jogador`, `vertice`, `ouro` | jogador | todos |
| `contratoEntregue` | `jogador`, `contrato` cumprido, `ouro`, `substituto` | jogador | todos |
| `prazosContratosReduzidos` | `prazos`: lista de `{ contrato, prazo }` após o fechamento da rodada | sistema | todos |
| `contratosVencidos` | `vencidos`, `substitutos`: contratos completos | sistema | todos |

`resultado` contém `turno`, `forca`, `defesa`, `partes`, `venceu`, `defensor`, `premiados` e `perdas` (`{ jogador, vertice }`). Um contrato contém `id`, `entreposto`, `pedido`, `premio` (`{ pontos, ouro }`) e `prazo`.

## Projeção e consumo

`eventosVisiveis` remove `visivel` e `publico` do resultado. Nas cinco variantes privadas, `EventoVisivel.dados` pode ser o formato completo ou apenas o público. O cliente deve verificar a presença do campo secreto depois de discriminar pelo tipo:

```ts
function recursoNarravel(evento: EventoVisivel) {
  if (evento.tipo !== 'recursoRoubado') return null;
  return 'recurso' in evento.dados ? evento.dados.recurso : null;
}
```

Um evento restrito sem `publico` é omitido para observadores não autorizados. A sequência pode, por isso, ter lacunas na visão de um observador. `n` sempre identifica o mesmo fato na sequência completa da partida.

O arnês de paridade confere cada frase nova do registro herdado contra o evento correspondente e seus parâmetros. Eventos adicionais descrevem mudanças que o registro antigo não narrava, como respostas de troca, o lançamento de uma ligação inicial e a redução dos prazos dos contratos.

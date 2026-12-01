# Protocolo de partidas — versão 1

`@vivelas/protocolo` exporta `VERSAO_PROTOCOLO = 1`, os tipos e os validadores manuais de HTTP e WebSocket. O código de produção do pacote não importa Workers nem Node; os tipos do motor são importados com `import type`. O conteúdo fornece a edição atual e o catálogo versionado de estilos. Os validadores devolvem `{ ok: true, valor }` ou `{ ok: false, erro: { codigo, params? } }` e recusam campos inesperados nos envelopes. A validação de uma intenção de jogo permanece no motor.

## Identidade e HTTP

Todas as rotas são autenticadas. Em produção, o Worker verifica assinatura, emissor, audiência e validade de `Cf-Access-Jwt-Assertion`. A identidade local existe somente em `AMBIENTE=dev` e quando o host é `localhost`, `127.0.0.1`, `[::1]`, termina em `.localhost` ou termina em `.test`: cabeçalho `X-Dev-Usuario`; no upgrade de WebSocket também é aceito `?dev_usuario=Ana`. Fora desses hosts, inclusive com `AMBIENTE=dev`, vale a identidade Cloudflare Access. O identificador retornado por `/api/eu` pertence à conta e conserva seu assento entre aparelhos. E-mail e sujeito do provedor nunca aparecem no protocolo. Em mutações HTTP e no upgrade WebSocket, um cabeçalho `Origin` presente deve corresponder exatamente à origem da URL; origem diferente ou `null` recebe HTTP 403. Clientes de linha de comando podem omitir esse cabeçalho, mantendo a autenticação obrigatória.

Os IDs de usuário e de partida são ULIDs; códigos de convite têm sete caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Timestamps e prazos são inteiros em milissegundos Unix. Assentos começam em zero. Os nomes recebem NFC, remoção de espaços nas pontas e redução de espaços consecutivos. A validação herdada admite 1–14 unidades UTF-16 de letras, marcas combinantes, números, espaços, `.`, `'`, `’` e `-`, com pelo menos uma letra ou número.

| Método e caminho | Corpo | Retorno |
|---|---|---|
| `GET /api/eu` | Nenhum | `RespostaEu`: usuário e suas partidas abertas, inclusive reservas de que é anfitrião ainda sem objeto inicializado; até 100, mais recentes primeiro. |
| `PATCH /api/eu` | `PedidoAlterarNome` | `RespostaAlterarNome`. |
| `POST /api/partidas` | `PedidoCriarSala`, todos os campos opcionais | `RespostaCriarSala`. O criador ocupa o primeiro assento. |
| `GET /api/partidas/:codigo` | Nenhum | `SalaPublica`; permite descobrir o id antes de conectar. |
| `GET /api/partidas/:id/ws` | Upgrade WebSocket | Canal de mensagens abaixo; exige identidade. |
| `GET /api/historico` | Nenhum | `RespostaHistorico`, até 100 partidas encerradas/abandonadas, mais recentes primeiro. |

Exemplos de respostas HTTP:

```json
{"usuario":{"id":"01K00000000000000000000000","nome":"Ana"},"partidas":[]}
```

```json
{"nome":"Ana D’Ávila"}
```

O segundo exemplo é o corpo de `PATCH /api/eu`; sua resposta é:

```json
{"usuario":{"id":"01K00000000000000000000000","nome":"Ana D’Ávila"}}
```

Criação com dois lugares e os demais padrões:

```json
{"vagas":2}
```

```json
{"id":"01K00000000000000000000001","codigo":"ABCD234"}
```

Resumo público retornado por `GET /api/partidas/ABCD234`:

```json
{
  "id":"01K00000000000000000000001",
  "codigo":"ABCD234",
  "estado":"sala",
  "anfitriao":"01K00000000000000000000000",
  "config":{
    "regras":{"id":"classico","versao":2,"modulos":[]},
    "mapa":{"id":"pequeno","opcoes":{"estilo":"sorteado","sementeMapa":123456}},
    "vagas":2,
    "relogio":{"decisaoMs":90000,"trocaMs":45000,"descarteMs":45000,"pausaMs":1800000,"abandonoMs":604800000,"botMs":250}
  },
  "assentos":[{"assento":0,"usuario":"01K00000000000000000000000","nome":"Ana","cor":"#C53135","brasao":"ancora","bot":false,"desistiu":false,"faltas":0}],
  "pausada":false,
  "niveisBotDisponiveis":["facil","normal"]
}
```

Histórico:

```json
{"partidas":[{"id":"01K00000000000000000000001","codigo":"ABCD234","estado":"encerrada","criadaEm":1796058000000,"iniciadaEm":1796058060000,"encerradaEm":1796061600000,"vencedor":"01K00000000000000000000000"}]}
```

A criação reserva o id, convite e a configuração completa no D1 antes de inicializar o Durable Object. Se essa inicialização falhar, o servidor devolve HTTP 503 com a reserva recuperável:

```json
{"codigo":"inicializacaoPendente","params":{"id":"01K00000000000000000000001","codigo":"ABCD234"}}
```

A sala continua aparecendo em `/api/eu` para o anfitrião. O cliente reutiliza esse id/código, sem repetir `POST /api/partidas`: tanto a consulta por convite quanto a abertura do WebSocket retomam a inicialização a partir do D1. A operação é idempotente e conserva a configuração, sementes e assentos se o objeto já tiver sido inicializado; `partidas.opcoes` guarda `ConfigSala` completa, inclusive depois de reconfigurações da sala.

Os resumos de `/api/eu` têm a mesma forma dos itens de histórico. `iniciadaEm`, `encerradaEm` e `vencedor` admitem `null`. O erro HTTP é diretamente `{ "codigo": "naoAutenticado" }`, sem frase nem envoltório adicional; `validarRespostaErro` também aceita `params` JSON.

## Configuração da sala

`ConfigSala` contém `regras`, `mapa`, `vagas` e `relogio`. Na criação, `validarCriarSala` completa campos ausentes e relógio parcial com os padrões abaixo. Na reconfiguração por WebSocket, envia-se a configuração completa. Limites de jogadores, mapas, versões e módulos disponíveis são conferidos contra o conteúdo e o motor; `classico@1` e `classico@2` aceitam 2–4 jogadores; a criação sem edição explícita usa `resolverRegrasAtuais('classico')` (atualmente 2). Os seis pares de cor/brasão disponíveis são dados de apresentação em `packages/conteudo/src/aparencia.ts`.

| Campo | Padrão |
|---|---|
| `regras` | `{ "id":"classico", "versao":2, "modulos":[] }`; resolvido pelo conteúdo, base implícita, expansões `bando` e `contratos`. |
| `mapa` | `{ "id":"pequeno", "opcoes":{"estilo":"sorteado"} }`; também existem `medio` e `grande`. |
| `vagas` | `4` |
| `relogio.decisaoMs` | `90000` |
| `relogio.trocaMs` | `45000` |
| `relogio.descarteMs` | `45000` |
| `relogio.pausaMs` | `1800000`, sem humano conectado. |
| `relogio.abandonoMs` | `604800000`, sem humano conectado; maior que `pausaMs`. |
| `relogio.botMs` | `250`, intervalo entre decisões automáticas. |

Todos os tempos são inteiros positivos. A semente do mapa é pública; a semente do jogo permanece privada, conforme o contrato abaixo. Bots usam `criarBot` e a interface `decidir(visao, acoes, sorteio)`. Cada assento de bot pode ter `nivelBot: "facil" | "normal" | "dificil"`; a omissão significa `normal`, inclusive para salas antigas. Humanos substituídos por ausência ou desistência sempre usam `normal`. O nível pertence aos metadados da sala, nunca a `ConfigPartida.jogadores` ou ao estado do motor.

`SalaPublica.niveisBotDisponiveis` anuncia os níveis aceitos pelo servidor: normalmente `["facil","normal"]`. `dificil` só entra na lista quando a variável de ambiente `BOT_DIFICIL` é exatamente `"ligado"`; a omissão ou qualquer outro valor o desabilita. `preencherBots` e `configurarBot` com esse nível desabilitado recebem `botDificilIndisponivel`, sem alterar assentos nem converter o nível. Iniciar uma sala que ainda contém bot difícil após desligar a variável também é recusado. O campo de capacidade é opcional na leitura de fotografias antigas; clientes devem assumir fácil/normal quando ausente. Respostas atuais sempre o incluem, inclusive nas salas já persistidas.

`ConfigSala.mapa.opcoes.sementeMapa` é a opção pública do mapa: inteiro sem sinal de 32 bits (`0` a `4294967295`). Pode ser enviado na criação ou na configuração completa pelo anfitrião; valores inválidos são recusados. Quando ausente na criação, o servidor sorteia; quando ausente numa reconfiguração, conserva a semente atual. A configuração publicada sempre a inclui. Salas antigas passam a expor sua semente de mapa já persistida, sem regenerar o tabuleiro. O código curto da interface é essa semente em base 36; mesmo código, tamanho e estilo, na mesma versão do gerador, produzem a mesma geografia. O servidor usa esse valor como `Sementes.mapa` ao iniciar. `Sementes.jogo` é sorteada independentemente com `crypto` e nunca aceita configuração do cliente nem aparece em mensagens ou respostas HTTP. O motor continua gerando a prévia e o mapa jogado. Nenhum esquema de estado, regra ou tabela D1 mudou.

`mapa.opcoes.estilo` aceita `sorteado`, `marAberto`, `terraFirme`, `ilhasIrmas`, `cordilheira`, `passagem` e `sertao`. O motor resolve o sorteio com a semente do mapa; a visão e a geografia identificam o estilo efetivo. Sem estilo explícito, a edição 1 conserva `marAberto` e a edição 2 usa `sorteado`. Valores desconhecidos são recusados na fronteira. `geografia.estilo` é opcional na leitura para permitir fotografias antigas.

## Cliente → servidor

Todo quadro é texto JSON com `v:1` e discriminante `tipo`. Um único comando de jogo corresponde a uma intenção; seu campo `jogador` precisa coincidir com o assento da conta autenticada.

| Mensagem | Exemplo | Efeito |
|---|---|---|
| `ola` | `{"v":1,"tipo":"ola","desde":-1}` | Primeiro contato; `-1` significa nenhum evento visto. |
| `sala/entrar` | `{"v":1,"tipo":"sala","acao":"entrar"}` | Ocupa a primeira vaga livre; a conta já sentada conserva seu lugar. |
| `sala/sair` | `{"v":1,"tipo":"sala","acao":"sair"}` | Libera a vaga na sala de espera. |
| `sala/trocarAssento` | `{"v":1,"tipo":"sala","acao":"trocarAssento","assento":1}` | Muda para uma vaga livre. |
| `sala/trocarCor` | `{"v":1,"tipo":"sala","acao":"trocarCor","cor":"#2463B4"}` | Escolhe uma cor disponível da lista do servidor. |
| `sala/expulsar` | `{"v":1,"tipo":"sala","acao":"expulsar","assento":1}` | Anfitrião libera o assento indicado. |
| `sala/preencherBots` | `{"v":1,"tipo":"sala","acao":"preencherBots","nivel":"normal"}` | Anfitrião preenche todas as vagas livres; `nivel` é opcional e vale `normal` quando omitido. |
| `sala/configurarBot` | `{"v":1,"tipo":"sala","acao":"configurarBot","assento":1,"nivel":"dificil"}` | Anfitrião altera o nível de um bot nativo antes de iniciar; humanos e assentos inexistentes são recusados. |
| `sala/iniciar` | `{"v":1,"tipo":"sala","acao":"iniciar"}` | Anfitrião inicia usando os assentos ocupados. |
| `comando` | `{"v":1,"tipo":"comando","id":"cmd-1","comando":{"jogador":0,"tipo":"padrao"}}` | Aplica uma intenção validada pelo motor. |
| `desistir` | `{"v":1,"tipo":"desistir"}` | Substituição definitiva por bot, com resultado `abandono`. |
| `ping` | `{"v":1,"tipo":"ping"}` | Responde `pong`. |

Reconfiguração completa pelo anfitrião:

```json
{"v":1,"tipo":"sala","acao":"configurar","config":{"regras":{"id":"classico","versao":2,"modulos":["contratos"]},"mapa":{"id":"medio","opcoes":{"estilo":"ilhasIrmas"}},"vagas":3,"relogio":{"decisaoMs":90000,"trocaMs":45000,"descarteMs":45000,"pausaMs":1800000,"abandonoMs":604800000,"botMs":250}}}
```

`comando.id` aceita 1–128 caracteres de `a-z`, `A-Z`, `0-9`, `_`, `.`, `:`, `-`. O cliente conserva o mesmo ID ao reenviar a mesma intenção. A chave de idempotência é `(assento, id)` e permanece no SQLite após reinício. Um `avanco.id` confirma essa intenção; reenvio não reaplica nem repete a transmissão para os rivais.

## Servidor → cliente

`bemVindo` contém a fotografia atual, a identidade do assento e os eventos faltantes. Na sala de espera, `visao` e `geografia` são `null`. `assento:null` indica espectador ainda sem vaga. Exemplo válido de sala vazia encerrada (o antigo anfitrião permanece como referência histórica):

```json
{"v":1,"tipo":"bemVindo","assento":null,"sala":{"id":"01K00000000000000000000001","codigo":"ABCD234","estado":"encerrada","anfitriao":"01K00000000000000000000000","config":{"regras":{"id":"classico","versao":2,"modulos":[]},"mapa":{"id":"pequeno","opcoes":{"estilo":"sorteado"}},"vagas":2,"relogio":{"decisaoMs":90000,"trocaMs":45000,"descarteMs":45000,"pausaMs":1800000,"abandonoMs":604800000,"botMs":250}},"assentos":[],"pausada":false},"geografia":null,"visao":null,"acoes":[],"prazos":[],"n":-1,"eventos":[]}
```

Em jogo, `geografia` contém exatamente a geografia liberada pelo motor (`formato`, `estilo`, `terrenos`, `mares`, `vertices`, `arestas`, `entrepostos`). Ela é enviada em `bemVindo` ao iniciar a partida e em cada reconexão. `visao` usa `VisaoDinamica`: a visão do motor sem `geografia` e sem `sementeMapa`. A semente pública chega em `sala.config.mapa.opcoes.sementeMapa`; a semente do jogo nunca é transmitida. A opção pública também pode acompanhar `visao.mapa.opcoes`, sem expor RNG ou sorteios privados.

`avanco` carrega os novos eventos, a visão dinâmica atual, as ações do destinatário e os prazos. Não há geografia nesses quadros. A visão dinâmica é uma fotografia substituível; não exige aplicar diferenças de objetos nem reconstruir o estado a partir dos eventos. Metadados pequenos de regras/mapa continuam na fotografia para identificar a edição. Exemplo reduzido de valores, com todos os campos do envelope e da visão:

```json
{"v":1,"tipo":"avanco","id":"cmd-1","n":3,"eventos":[{"n":3,"tipo":"turnoEncerrado","turno":1,"autor":0,"dados":{"jogador":0,"proximo":1}}],"visao":{"versaoEsquema":2,"regras":{"id":"classico","versao":2,"modulos":[]},"mapa":{"id":"pequeno","opcoes":{"estilo":"marAberto"}},"fase":"rolar","atual":1,"turno":1,"vencedor":null,"construcoes":{},"ligacoes":{},"jogadores":[{"id":0,"bot":false},{"id":1,"bot":false}],"modulos":{}},"acoes":[],"prazos":[{"jogador":1,"tipo":"rolar","venceEm":1796058150000}]}
```

Os valores de `jogadores`, `modulos`, `construcoes`, `ligacoes` e `acoes` reais vêm diretamente da projeção do motor. O exemplo acima ilustra o formato sem reproduzir um tabuleiro inteiro. Não se deve produzir jogadas a partir desses exemplos: o cliente usa somente as ações que recebeu.

`sala` substitui o resumo da sala; exemplo após sua última pessoa sair:

```json
{"v":1,"tipo":"sala","sala":{"id":"01K00000000000000000000001","codigo":"ABCD234","estado":"encerrada","anfitriao":"01K00000000000000000000000","config":{"regras":{"id":"classico","versao":2,"modulos":[]},"mapa":{"id":"pequeno","opcoes":{"estilo":"sorteado"}},"vagas":2,"relogio":{"decisaoMs":90000,"trocaMs":45000,"descarteMs":45000,"pausaMs":1800000,"abandonoMs":604800000,"botMs":250}},"assentos":[],"pausada":false}}
```

As demais mensagens:

| Mensagem | Exemplo | Significado |
|---|---|---|
| `recusa` | `{"v":1,"tipo":"recusa","id":"cmd-1","erro":{"codigo":"acaoIndisponivel"}}` | Intenção recusada; `id:null` se não houver comando identificável. |
| `presenca` | `{"v":1,"tipo":"presenca","assentos":[{"assento":0,"conectado":true,"bot":false},{"assento":1,"conectado":false,"bot":true}]}` | Fotografia da presença por conexão e do controle por bot. |
| `fim` | `{"v":1,"tipo":"fim","resultado":{"estado":"encerrada","vencedor":0,"jogadores":[{"assento":0,"pontos":10,"resultado":"vitoria"},{"assento":1,"pontos":7,"resultado":"derrota"}]}}` | Resultado por assento; ausência definitiva pode usar `abandonada`, vencedor `null` e `abandono`. |
| `pong` | `{"v":1,"tipo":"pong"}` | Resposta ao `ping`. |

`prazo` contém `{ jogador, tipo, venceEm }`. A lista descreve todas as decisões pendentes e permite mostrar quem deve agir e quanto tempo falta sem reproduzir regras no cliente. Três faltas consecutivas ativam o bot temporário; uma intenção válida da conta reassume o assento e zera as faltas. `desistir` não permite reassumir.

## Conexão e reconexão

1. O cliente obtém `/api/eu`, cria uma sala ou resolve seu convite com `GET /api/partidas/:codigo`.
2. Abre `/api/partidas/:id/ws` e envia `ola` antes das intenções de sala/jogo. Na primeira conexão usa `desde:-1`.
3. O servidor responde `bemVindo` com todos os eventos visíveis cujo `n > desde`, na ordem original, e a visão atual. Ao iniciar a partida, todas as conexões recebem novo `bemVindo` com a geografia.
4. O cliente substitui a visão pela fotografia recebida e guarda o `n` do envelope. Para animar, processa somente eventos ainda não vistos; numerações podem ter lacunas porque a visibilidade do motor filtra eventos privados.
5. Após queda, abre outro WebSocket com a mesma identidade e manda o último `n` confirmado. Não precisa provar a posse do assento com código separado. Um cursor maior que o último evento é recusado.
6. Se ficou sem resposta a um comando, reenvia o mesmo `id`. A resposta persistida pode ter `n` menor que o atual: serve para confirmar a intenção, sem substituir uma fotografia mais recente. Nunca invente novo ID para a mesma tentativa.

O `n` é o último número de evento do motor, não o número de comandos; começa em `-1` antes de qualquer evento. Os eventos começam em zero. `bemVindo.eventos` oferece a reposição, sem precisar reenviar geografia em cada `avanco`. A retomada usa as projeções autorizadas do assento; nunca distribui o registro bruto do objeto.

## Limites e erros

Entradas HTTP e quadros WebSocket têm no máximo 8 KiB UTF-8; quadros binários são recusados. O servidor limita cada conexão a 30 mensagens por segundo, cada usuário a 3 conexões por partida e cada anfitrião a 3 salas/partidas abertas. São limites de proteção de transporte, independentes dos limites de jogadores do conteúdo. Quadros de saída com geografia podem ser maiores que 8 KiB; o limite de entrada não corta visões nem eventos autorizados.

| Código | Contexto / ação do cliente |
|---|---|
| `naoAutenticado` | HTTP 401; renovar a autenticação. |
| `origemInvalida` | HTTP 403; mutação ou upgrade com `Origin` diferente da origem do servidor. |
| `inicializacaoPendente` | HTTP 503; `params:{id,codigo}` identifica a sala já reservada. Recuperar por convite ou WebSocket usando essa reserva. |
| `nomeInvalido` | Nome fora da validação descrita acima. |
| `configuracaoInvalida` | Configuração, regras, mapa, módulos ou relógio inválidos. |
| `quantidadeJogadoresInvalida` | Quantidade fora dos limites da edição. |
| `mensagemInvalida` | Corpo HTTP ausente, JSON/UTF-8 inválido. |
| `mensagemMalformada` | Quadro/estrutura WebSocket inválidos; corrigir a mensagem. |
| `mensagemGrande` | Entrada supera 8192 bytes. |
| `versaoIncompativel` | Recarregar o cliente para obter o protocolo suportado. |
| `olaObrigatorio` | Enviar `ola` antes de usar a mesa. |
| `cursorInvalido` | Cursor de retomada no futuro; reconciliar com `ola.desde:-1`. |
| `limiteMensagens` | Reduzir frequência da conexão. |
| `limiteConexoes` | Fechar outra conexão desta conta antes de abrir a quarta. |
| `limiteSalas` | Encerrar/sair das salas sob sua responsabilidade antes de criar outra. |
| `websocketNecessario` | HTTP 426; usar upgrade WebSocket. |
| `partidaNaoEncontrada` | Convite/id não existe. |
| `rotaNaoEncontrada` | Caminho/método não atendido. |
| `salaFechada` | Operação de sala depois do início/encerramento. |
| `salaLotada` | Nenhuma vaga disponível. |
| `somenteAnfitriao` | Operação restrita ao anfitrião. |
| `semAssento` | A conta ainda não está sentada. |
| `botDificilIndisponivel` | Bot difícil desabilitado neste servidor. Manter o nível escolhido visível e oferecer outro nível; nunca degradar silenciosamente. |
| `assentoInvalido` | Assento inexistente ou fora da capacidade. |
| `assentoOcupado` | Destino ocupado ou redução de vagas descartaria alguém. |
| `corInvalida` | Cor fora da lista do servidor. |
| `corOcupada` | Cor usada por outro assento. |
| `useSair` | Anfitrião tentou expulsar a si mesmo. |
| `partidaNaoIniciada` | Comando/desistência sem partida em andamento. |
| `jogadorIncorreto` | `comando.jogador` não pertence à conta autenticada. |
| `jogadorDesistiu` | Assento abandonado definitivamente. |
| `comandoMalformado`, `comandoDesconhecido`, `acaoIndisponivel`, `recursosInsuficientes`, `semPendencia`, `semAcaoPadrao` | Recusas do motor; atualizar a oferta de ações, sem deduzir permissões no cliente. |
| `erroInterno` | Falha interna; detalhes ficam somente nos logs. Reconectar/repetir a mesma intenção com o mesmo ID. |

Erros preservam códigos do motor e podem carregar `params: Record<string, Json>`. O cliente concentra todas as frases, inclusive mensagens de espera, de recusa e de versão incompatível.

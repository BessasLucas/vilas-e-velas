# Contrato do servidor

`apps/servidor` roda na Cloudflare: um Worker na frente, um Durable Object por partida e D1 como catálogo. Ele é o único lugar que aplica comandos em partidas online. Não contém regra de jogo: toda decisão vem de `@vivelas/motor`.

## Peças

| Peça | Responsabilidade |
|---|---|
| Worker (`src/worker.ts`) | Autenticar, rotear HTTP, encaminhar WebSocket ao objeto da partida, servir os arquivos estáticos |
| `PartidaDO` | Autoridade de uma mesa: sala de espera, estado, registro de comandos, conexões, relógio, presença |
| D1 | Usuários, índice de partidas, participantes, resultados, arquivo de partidas encerradas |
| `Identidade` | Interface que transforma um pedido em usuário. Implementações: `AccessCloudflare` (produção) e `IdentidadeLocal` (desenvolvimento e testes) |

## Identidade

- Produção: o site fica atrás do Cloudflare Access. O Worker valida o cabeçalho `Cf-Access-Jwt-Assertion` contra as chaves públicas de `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, conferindo assinatura, `aud` (`ACCESS_AUD`), emissor e validade. Pedido sem JWT válido recebe 401, mesmo que tenha passado pelo Access.
- O usuário é encontrado ou criado em `usuarios` pelo par (provedor, sujeito). O e-mail é guardado para suporte e nunca é enviado a outros jogadores.
- O assento pertence ao usuário. Voltar à partida de outro aparelho funciona sem código extra.
- Desenvolvimento: `IdentidadeLocal` aceita um cabeçalho `X-Dev-Usuario` somente quando a variável `AMBIENTE` é `dev` **e** o host do pedido é `localhost`, `127.0.0.1`, `[::1]`, termina em `.localhost` ou termina em `.test`. Fora desses hosts o Worker usa `AccessCloudflare` mesmo em ambiente `dev`.

## D1

```sql
CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,                -- ULID
  provedor TEXT NOT NULL,             -- 'access'
  sujeito TEXT NOT NULL,              -- 'sub' do JWT
  email TEXT NOT NULL,
  nome TEXT NOT NULL,                 -- nome de exibição, editável
  criado_em INTEGER NOT NULL,
  visto_em INTEGER NOT NULL,
  UNIQUE (provedor, sujeito)
);

CREATE TABLE partidas (
  id TEXT PRIMARY KEY,                -- ULID; também é o nome do Durable Object
  codigo TEXT NOT NULL UNIQUE,        -- convite de 7 caracteres
  estado TEXT NOT NULL,               -- 'sala' | 'em_jogo' | 'encerrada' | 'abandonada'
  regras_id TEXT NOT NULL,
  regras_versao INTEGER NOT NULL,
  modulos TEXT NOT NULL,              -- JSON
  opcoes TEXT NOT NULL,               -- JSON: mapa, relógio, etc.
  anfitriao TEXT NOT NULL REFERENCES usuarios(id),
  criada_em INTEGER NOT NULL,
  iniciada_em INTEGER,
  encerrada_em INTEGER,
  vencedor TEXT REFERENCES usuarios(id)
);

CREATE TABLE partida_jogadores (
  partida TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  assento INTEGER NOT NULL,
  usuario TEXT REFERENCES usuarios(id),   -- NULL = bot
  nome TEXT NOT NULL,
  cor TEXT NOT NULL,
  pontos INTEGER,
  resultado TEXT,                         -- 'vitoria' | 'derrota' | 'abandono'
  PRIMARY KEY (partida, assento)
);
CREATE INDEX partidas_do_usuario ON partida_jogadores(usuario, partida);

CREATE TABLE partida_arquivo (
  partida TEXT PRIMARY KEY REFERENCES partidas(id) ON DELETE CASCADE,
  versao_esquema INTEGER NOT NULL,
  config TEXT NOT NULL,                   -- ConfigPartida em JSON
  sementes TEXT NOT NULL,
  comandos TEXT NOT NULL                  -- lista ordenada, JSON
);
```

Migrações em `apps/servidor/migrations/`, numeradas, só para frente. As tabelas herdadas `salas` e `comandos` continuam existindo enquanto o cliente herdado estiver no ar e não são tocadas.

## PartidaDO

Armazenamento SQLite do próprio objeto:

- `meta`: configuração da sala, assentos, estado da sala, sementes, prazos.
- `comandos`: `(n, assento, id_cliente, comando, recebido_em)`. Fonte de verdade da partida.
- `instantaneo`: último `Estado` do motor e o `n` a que corresponde. É cache: pode ser reconstruído repetindo os comandos.
- `eventos`: eventos do motor com seu número, para reenviar a quem reconecta.

Regras:

- Um comando por vez. O objeto é de linha única, então não existe disputa de revisão.
- Idempotência por `(assento, id_cliente)`: reenvio devolve o mesmo resultado sem aplicar de novo.
- A semente do jogo é sorteada com `crypto` na criação e nunca sai do objeto.
- Depois de aplicar, cada conexão recebe a `visao` e os `eventosVisiveis` do seu assento.
- Usa a API de hibernação de WebSocket. Nada essencial fica só em memória.
- Ao encerrar, grava resultado em D1 (`partidas`, `partida_jogadores`, `partida_arquivo`).

### Sala de espera

- Criar, entrar por código, sair, trocar de assento e de cor, anfitrião expulsar, anfitrião iniciar.
- Quem sai da sala libera a vaga. Se o anfitrião sai, o mais antigo vira anfitrião; se a sala esvazia, é encerrada.
- O anfitrião configura mapa, estilo (`mapa.opcoes.estilo`), módulos e relógio; pode preencher vagas com bots e alterar o nível de cada bot nativo pela ação `configurarBot`. O protocolo admite `facil`, `normal` e `dificil`; omissão usa `normal`. O servidor aceita `dificil` somente com `BOT_DIFICIL="ligado"`. A variável é opcional e desligada por padrão; nenhum arquivo de configuração publicado é alterado para habilitá-la. `preencherBots`/`configurarBot` recusam esse nível com `botDificilIndisponivel` quando desabilitado, sem alteração parcial nem conversão silenciosa. Iniciar uma sala ainda configurada com difícil após desligar a variável também é recusado. Partidas já iniciadas conservam seus níveis.
- Novas salas usam `resolverRegrasAtuais('classico')` e estilo `sorteado`; partidas existentes preservam a edição gravada. O conteúdo resolve os seis estilos, e o motor executa o sorteio reproduzível.
- Níveis são metadados dos assentos na sala, persistidos no `meta` do objeto. O motor recebe somente `{id, bot}`; substitutos por ausência/desistência sempre usam nível normal. O adaptador usa `ORCAMENTO_SERVIDOR`, e o transporte local usa `ORCAMENTO_LOCAL`, ambos de `@vivelas/bots`. A estratégia só recebe visão redigida e ações legais.
- A sala publica `niveisBotDisponiveis` conforme o ambiente atual: fácil/normal ou fácil/normal/difícil. O custo medido do difícil (~500 ms de CPU por decisão) excede o orçamento publicado (~10 ms); a autorização exige decisão explícita de operação. Os testes habilitam a variável somente na configuração do pool, com casos adicionais para ausência e valores diferentes de `ligado`.
- O anfitrião configura `mapa.opcoes.sementeMapa`, uint32 público. Sem valor inicial, o servidor sorteia; reconfiguração sem valor conserva o mapa. Todos recebem a semente resolvida, junto de tamanho e estilo, no HTTP da sala e em `sala`/`bemVindo`. O início usa exatamente essa semente no motor. A prévia do cliente usa o mesmo gerador, sem controlar a semente privada do jogo. Salas antigas expõem sua semente persistida quando lidas; o RNG privado não muda.
- Estilo e semente pública acompanham a configuração JSON em `partidas.opcoes`; não há alteração de esquema D1.
- Limites de jogadores vêm do conjunto de regras.

### Relógio, presença e abandono

- Cada entrada de `pendencias(estado)` tem um prazo, configurável na sala (padrão: 90 s por decisão; trocas e descartes 45 s). Um alarme do objeto dispara no prazo mais próximo.
- Estourou o prazo: aplica `acaoPadrao(estado, jogador)` e marca uma falta. Três faltas seguidas e o assento passa a ser jogado por um bot até o jogador agir de novo.
- Presença é derivada das conexões abertas. Os outros jogadores veem quem está conectado.
- Desistir é um pedido explícito: o assento vira bot até o fim e o resultado do jogador é `abandono`.
- Partida sem nenhum humano conectado por 30 minutos é pausada; sem ninguém por 7 dias é marcada como `abandonada` e arquivada.

## API

HTTP (JSON, sempre autenticado):

| Método e caminho | Função |
|---|---|
| `GET /api/eu` | Usuário atual e suas partidas em aberto |
| `PATCH /api/eu` | Alterar nome de exibição |
| `POST /api/partidas` | Criar sala; devolve id e código |
| `GET /api/partidas/:codigo` | Resumo público da sala |
| `GET /api/partidas/:id/ws` | Abre o WebSocket da mesa |
| `GET /api/historico` | Partidas encerradas do usuário |

WebSocket. Mensagens validadas por `@vivelas/protocolo`, com campo `v` de versão do protocolo:

Cliente → servidor: `ola { desde }`, `sala { acao, ... }`, `comando { id, comando }`, `desistir`, `ping`.

Servidor → cliente: `bemVindo { assento, sala, visao, acoes, prazos, n }`, `sala { ... }`, `avanco { n, eventos, visao, acoes, prazos }`, `recusa { id, erro }`, `presenca { ... }`, `fim { resultado }`, `pong`.

- `ola.desde` é o último `n` que o cliente viu. O servidor responde com os eventos que faltam e a visão atual.
- `acoes` é o `acoesLegais` do assento. O cliente não calcula regra.
- Cliente com versão de protocolo incompatível recebe um erro que pede para recarregar.

## Limites e proteção

- Tamanho máximo de mensagem de 8 KiB; limite de mensagens por conexão por segundo; no máximo 3 conexões por usuário por partida.
- Limite de salas abertas por usuário.
- Todo erro devolvido ao cliente é um código. Detalhes internos só no log.

## Testes obrigatórios

1. Integração com `@cloudflare/vitest-pool-workers`: partida completa de bots por WebSocket, do convite ao arquivo em D1.
2. Reconexão no meio da partida: o cliente recebe exatamente os eventos que perdeu.
3. Reenvio do mesmo comando não aplica duas vezes.
4. Relógio: prazo estourado aplica a ação padrão; três faltas trocam por bot; jogador que volta reassume.
5. Sala: sair libera vaga, anfitrião é transferido, sala vazia é encerrada.
6. Segredo: nenhuma mensagem enviada a um assento contém mão ou cartas de outro, semente do jogo, RNG ou baralho. A semente do mapa é pública; prévia, início e reconexão conservam o mesmo valor.
7. Reconstrução: apagar o instantâneo e repetir os comandos devolve o mesmo estado.
8. Identidade: JWT ausente, expirado, com `aud` errado ou assinatura inválida é recusado.

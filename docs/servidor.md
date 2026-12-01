# Contrato do servidor

`apps/servidor` roda na Cloudflare: um Worker na frente, um Durable Object por partida e D1 como catálogo. Ele é o único lugar que aplica comandos em partidas online. Não contém regra de jogo: toda decisão vem de `@vivelas/motor`.

## Peças

| Peça | Responsabilidade |
|---|---|
| Worker (`src/worker.ts`) | Autenticar, rotear HTTP, encaminhar WebSocket ao objeto da partida, servir os arquivos estáticos |
| `PartidaDO` | Autoridade de uma mesa: sala de espera, estado, registro de comandos, conexões, relógio, presença |
| D1 | Usuários, índice de partidas, participantes, resultados, arquivo de partidas encerradas |
| `Identidade` | Interface que transforma um pedido em usuário. Implementações: `AccessCloudflare`, `IdentidadeAparelho` e `IdentidadeLocal` (desenvolvimento e testes) |

## Identidade

- `IDENTIDADE=aparelho` abre o site sem login. `IDENTIDADE=access`, ausente, vazia ou com qualquer outro valor mantém Access: a escolha falha fechada. A variável publicada é configurada pelo dono, sem alterar `wrangler.jsonc`. A proteção externa do Cloudflare Access também deve acompanhar o modo escolhido; o Worker não remove uma política do Access.
- **Access:** o Worker valida `Cf-Access-Jwt-Assertion` contra as chaves de `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, conferindo assinatura, `aud` (`ACCESS_AUD`), emissor e validade. Sem JWT válido, todas as rotas, inclusive os arquivos estáticos e o resumo de convite, recebem 401. O usuário é encontrado ou criado pelo par (`access`, `sub`); o e-mail fica guardado para suporte e nunca é enviado a outros jogadores. O assento pertence à conta e pode ser retomado de outro aparelho.
- **Aparelho:** o primeiro pedido que precisa de identidade gera 32 bytes com `crypto.getRandomValues`. A credencial, em hexadecimal, fica exclusivamente no cookie `__Host-vivelas-aparelho`: `HttpOnly; Secure; SameSite=Lax; Path=/`, sem `Domain`, com `Max-Age=15552000` e `Expires` (180 dias). HTTPS é necessário. Cada uso autenticado renova o cookie e `visto_em`, inclusive na abertura de WebSocket. Após 180 dias sem uso, a credencial também deixa de ser reconhecida no servidor.
- Em `usuarios`, o aparelho usa `provedor='aparelho'`, `sujeito=SHA-256(credencial)` em hexadecimal e `email=''`. O cookie bruto não vai para D1, corpo HTTP, URL, log, mensagem WebSocket nem pedido interno ao Durable Object. Cookie ausente, desconhecido, expirado, malformado, repetido ou grande demais gera um visitante novo, sujeito ao limite por IP. Um cookie apresentado pelo cliente nunca é cadastrado como nova credencial.
- Página, arquivos estáticos e `GET /api/partidas/:codigo` são públicos no modo aparelho e não criam usuário nem cookie. Rotas inexistentes e pedidos sem upgrade também não criam identidade. `GET /api/eu`, histórico, alteração de nome, criação de sala e upgrade WebSocket precisam de identidade. Respostas com cookie usam `Cache-Control: no-store`.
- O visitante começa como `Jogador`. A tela pede e salva o nome por `PATCH /api/eu` antes de criar ou entrar em sala, nos dois modos. No modo aparelho, trocar de navegador/aparelho ou limpar os dados perde o assento; não há transferência para uma conta Access ao alternar a configuração. O cliente usa os mesmos `fetch` e WebSocket na mesma origem, sem ler o cookie nem conhecer o modo.
- **Desenvolvimento:** `IdentidadeLocal` tem precedência somente com `AMBIENTE=dev` **e** host `localhost`, `127.0.0.1`, `[::1]`, terminado em `.localhost` ou `.test`. Nesse caso aceita `X-Dev-Usuario` e, somente no upgrade WebSocket, `dev_usuario` na URL. Fora desses hosts usa o modo configurado, mesmo em `dev`.

## D1

```sql
CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,                -- ULID
  provedor TEXT NOT NULL,             -- 'access' | 'aparelho' (ou 'dev' localmente)
  sujeito TEXT NOT NULL,              -- 'sub' do JWT ou SHA-256 da credencial do aparelho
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

Os aparelhos reaproveitam `usuarios`, sem alterar a migração `0001`. A nova `0002_limite_identidades.sql` deve ser aplicada antes de ativar o modo aparelho; cria apenas `limites_identidades(chave, quantidade, expira_em)` e um índice de expiração. Essa tabela guarda contadores temporários de criação, sem IP bruto. O D1 já disponível permite uma reserva atômica compartilhada entre instâncias do Worker, sem novo binding ou serviço.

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

HTTP (JSON; resumo de convite público somente no modo aparelho):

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
- Novas identidades de aparelho: `LIMITE_IDENTIDADES_POR_IP` (padrão **10**) por `JANELA_IDENTIDADES_SEGUNDOS` (padrão **3600**). Configuração ausente ou inválida usa os padrões; os valores devem ser inteiros positivos. O contador usa uma janela fixa alinhada ao relógio, portanto pode haver duas cotas próximas à virada da janela.
- O IP vem de `CF-Connecting-IP`, preenchido pela Cloudflare. Ausência ou formato inválido compartilha um contador, sem abrir exceção ao limite. A chave persistida é SHA-256 de IP + início + duração da janela. IP bruto nunca entra em `usuarios` nem na tabela do limite. Os contadores vencidos são apagados na próxima tentativa de criar uma identidade; se não houver novas tentativas, permanecem inativos até essa limpeza.
- Limpeza e reserva do contador executam em um batch D1; o incremento condicional impede exceder a cota sob concorrência. Identidade já conhecida não consome a cota. Excesso recebe HTTP 429 com `limiteIdentidades`, sem criar usuário ou cookie. O cliente apresenta uma frase para aguardar e tentar novamente. Limites por usuário, mensagem e conexão continuam valendo nos dois modos.
- Mutações HTTP e upgrade WebSocket rejeitam `Origin` diferente da origem da URL. No modo aparelho, `Origin` também é obrigatório: ausente ou `null` recebe 403 (`origemInvalida`) antes de resolver identidade. Access e desenvolvimento local conservam a aceitação de pedidos sem `Origin`.
- Todo erro devolvido ao cliente é um código. No modo aparelho, falhas internas registram somente o código da falha, sem despejar objetos de erro ou pedidos que possam conter a credencial.

## Testes obrigatórios

1. Integração com `@cloudflare/vitest-pool-workers`: partida completa de bots por WebSocket, do convite ao arquivo em D1.
2. Reconexão no meio da partida: o cliente recebe exatamente os eventos que perdeu.
3. Reenvio do mesmo comando não aplica duas vezes.
4. Relógio: prazo estourado aplica a ação padrão; três faltas trocam por bot; jogador que volta reassume.
5. Sala: sair libera vaga, anfitrião é transferido, sala vazia é encerrada.
6. Segredo: nenhuma mensagem enviada a um assento contém mão ou cartas de outro, semente do jogo, RNG ou baralho. A semente do mapa é pública; prévia, início e reconexão conservam o mesmo valor.
7. Reconstrução: apagar o instantâneo e repetir os comandos devolve o mesmo estado.
8. Identidade: JWT ausente, expirado, com `aud` errado ou assinatura inválida é recusado.
9. Aparelho: atributos e renovação do cookie, mesmo navegador conserva usuário, navegadores diferentes não compartilham usuário; cookies inválidos ou desconhecidos criam visitante novo.
10. Página, estáticos e resumo público não criam usuário; modo Access ausente/inválido continua fechado.
11. WebSocket com cookie e origem correta, recusa de origem ausente/externa, partida completa entre dois aparelhos e reconexão recuperando o assento.
12. Limite por IP, concorrência, expiração da janela e ausência de IP; cookie fora de corpos HTTP, mensagens e logs, apenas SHA-256 em D1.

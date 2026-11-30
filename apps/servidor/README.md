# Servidor de partidas

Worker `vivelas-mesa`, um `PartidaDO` SQLite por partida e catálogo D1. O contrato público e os exemplos estão em [docs/protocolo.md](../../docs/protocolo.md).

## Desenvolvimento

Na raiz, com Node 22.13 ou superior:

```sh
npm ci
npm run dev:servidor
```

O comando aplica as migrações **locais** e inicia Wrangler com `AMBIENTE=dev`. A identidade HTTP usa `X-Dev-Usuario`; WebSocket no navegador também aceita `?dev_usuario=identificador`. O usuário pode definir o nome por `PATCH /api/eu`. Nenhuma credencial Cloudflare ou login é necessário para essa execução.

Em outro terminal:

```sh
npm run fumaca --workspace @vivelas/servidor -- --jogadores=2
```

O cliente cria usuários de desenvolvimento, usa convites e WebSockets, sorteia ações legais até a vitória e imprime duração, comandos, resultado e medianas dos tamanhos das mensagens. Aceita `--url=http://localhost:8787`, `--jogadores=2|3|4` e `--intervalo=60` (milissegundos entre comandos). O bot provisório do servidor apenas resolve pendências e encerra turnos; a fumaça usa jogadores automáticos externos que também constroem e pontuam.

## Configuração

Somente `apps/servidor/wrangler.jsonc` pertence a este Worker. O arquivo da raiz e o deploy herdado não são usados. O identificador D1 está como marcador local; antes de um deploy futuro será necessário configurar o banco real, `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD`. O padrão é produção: sem JWT válido, a aplicação responde 401. A política Access (Google e sessão de sete dias) é configuração externa, não criada por este código.

Mutações HTTP e upgrades WebSocket conferem `Origin` quando presente: deve ser exatamente a origem da URL da aplicação. Isso impede que outro site use a sessão Access do jogador para controlar sua mesa. Clientes de linha de comando podem omitir `Origin`; a identidade continua obrigatória.

O bloco opcional de assets está comentado até `apps/web/dist` existir. Ele aponta para `../web/dist`, binding `ASSETS`, fallback SPA e `run_worker_first: true`, para autenticar também os arquivos estáticos.

## Persistência e relógio

O objeto persiste configuração, sementes, assentos, faltas, presença ausente, prazos e intenção de sincronização com D1. As conexões guardam identidade e limite de mensagens em anexos hibernáveis. Comando, eventos, instantâneo e resposta idempotente são gravados na mesma transação SQLite. O catálogo é publicado por uma intenção persistida com novas tentativas por alarme; uma falha temporária de D1 não desfaz uma jogada confirmada.

A criação reserva id, convite e `ConfigSala` completa no D1 antes de inicializar o objeto. Se a inicialização falhar, HTTP 503 `inicializacaoPendente` devolve `params:{id,codigo}`; a reserva permanece visível ao anfitrião em `/api/eu`. Consultar esse convite ou conectar pelo mesmo id repete a inicialização idempotente a partir do D1, sem criar outra sala. Uma inicialização já concluída conserva sementes, assentos e estado existentes.

O log de comandos é a fonte de verdade. Sem instantâneo, `criarPartida` e `aplicar` reconstroem o estado; nenhum segredo entra no transporte. O arquivo de replay é escrito em D1 somente no encerramento. O relógio `Relogio.agora()` é injetável nos testes, sem rotas de depuração na API pública.

## Verificação

```sh
npm run verificar
npm run test --workspace @vivelas/servidor
```

O workspace isola Vitest 4.1, exigido pelo pacote solicitado `@cloudflare/vitest-pool-workers` 0.23.0. A suíte dos pacotes continua em Vitest 5. O pool está descontinuado em favor de `@cloudflare/vitest-plugin`; a suíte fixa a compatibilidade em `2026-08-15`, data do workerd incluído pelo pool. O Worker local usa o Wrangler atual e a data `2026-11-30`.

Os testes usam SQLite, D1 e WebSockets reais do workerd, incluindo remoção do instantâneo e `evictDurableObject` entre comandos. Os arquivos de log do Wrangler ficam em `.wrangler/logs`, ignorados pelo Git.

Dependências novas de produção: `jose` para validação de assinatura e claims JWT e os quatro workspaces internos. Dependências de desenvolvimento: Wrangler para execução local, tipos Workers, pool Cloudflare e sua versão compatível do Vitest. Overrides restritos ao pool atualizam `undici`, `sharp` e `zod`, dependências transitivas desatualizadas do pacote descontinuado. Os validadores do protocolo continuam escritos à mão, sem biblioteca de validação.

## Referências consultadas

APIs verificadas em 30/11/2026:

- [Workers e assets](https://developers.cloudflare.com/workers/static-assets/binding/).
- [SQLite e transações de Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/).
- [WebSockets e hibernação](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).
- [Alarmes](https://developers.cloudflare.com/durable-objects/api/alarms/).
- [D1 e instruções preparadas](https://developers.cloudflare.com/d1/worker-api/prepared-statements/).
- [Integração Vitest](https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/) e [APIs de teste](https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/).
- [Validação do JWT do Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

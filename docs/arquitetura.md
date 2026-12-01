# Arquitetura do Vilas e Velas

Este documento descreve para onde o projeto vai e por quê. É a referência para qualquer pessoa ou agente que for mexer no código. Decisões pontuais ficam registradas no fim, em "Decisões".

## Objetivo

Um jogo de tabuleiro online, jogado principalmente no celular, com muitas partidas simultâneas, que vai receber expansões, mapas novos e mudanças de regra sem quebrar as partidas em andamento nem o que já existe.

## Diagnóstico do código herdado (novembro de 2026)

O que está bom e será aproveitado:

- `js/regras.js` e `js/tabuleiro.js` são lógica pura, sem tela. O servidor já os usa como autoridade (`online/motor.cjs`), com visão redigida por assento.
- `online/salas.mjs` trata reenvio de comandos e corridas de revisão corretamente.
- A direção de arte (terrenos, peças, tipografia, paleta) está definida e fica.

O que impede o jogo de crescer:

1. **Dados.** Uma partida é uma linha na tabela `salas` com o estado inteiro num JSON. Não existem usuários, histórico, registro de jogadas nem versão das regras. Mudar uma regra altera o significado das partidas salvas.
2. **Regras fixas no código.** Custos, cartas, tecnologias, limites e formatos de mapa são constantes dentro de um módulo de 1.285 linhas. Bando e Contratos são `if` espalhados. Cada expansão exigiria editar o núcleo. O limite de quatro jogadores está embutido.
3. **Sorteio não reproduzível.** O servidor sorteia com `crypto` a cada chamada. Não dá para repetir uma partida para auditar ou investigar um bug.
4. **Cliente decide regra.** A interface chama funções de `Regras` sobre um estado parcial para saber o que oferecer. A regra fica duplicada entre servidor e tela.
5. **Tempo real por consulta periódica.** Cada aparelho consulta o servidor a cada 1,8 s. O custo cresce com o número de jogadores conectados e a jogada do outro demora a aparecer.
6. **Partida refém.** Não há relógio de turno, presença nem substituição. Quem sai ou não responde a uma troca trava a mesa para sempre. O assento vive no `localStorage`: trocar de aparelho é perder o lugar.
7. **Celular.** O painel de ações fica abaixo da dobra enquanto o mapa captura o toque; "Aceitar troca" aparece fora da tela; quase todos os botões têm entre 22 e 36 px de altura; dicas dependem de passar o mouse; os recursos pesam 35 MB, com 8 MB de imagens embutidas em JavaScript.
8. **Sem rede de proteção.** Não há tipos, lint, CI nem testes de interface.

## Estrutura do repositório

```
packages/
  motor/       Regras do jogo: puro, determinístico, sem tela e sem rede.
  conteudo/    Dados: regras-base, expansões, mapas. Versionados.
  protocolo/   Formatos trocados entre cliente e servidor, validados em tempo de execução.
  bots/        Jogadores automáticos, usando só a API pública do motor.
apps/
  servidor/    Cloudflare Worker, um Durable Object por partida, D1.
  web/         Cliente pensado primeiro para celular.
docs/          Arquitetura, contrato do motor, regras, deploy.
(raiz)         Código herdado: index.html, js/, expedicao/, online/, assets/.
```

O código herdado permanece onde está e continua sendo a versão publicada até o cliente novo atingir paridade. Ele também serve de oráculo: os testes comparam o motor novo com `js/regras.js` jogada a jogada. Nada dele é movido ou apagado antes disso.

### Regras de dependência

```
conteudo ─┐
          ├─> motor <── bots
protocolo ┘      ^
                 │
   apps/servidor ┴ apps/web
```

- `motor` não importa nada de `apps/`, não usa DOM, `Date`, `Math.random`, `crypto` nem rede.
- `apps/web` nunca decide regra: desenha a visão e oferece as ações que o motor listou.
- `apps/servidor` é o único lugar que aplica comandos em partidas online.

## Motor

Contrato completo em [motor.md](motor.md). Em resumo:

- **Comando → eventos → estado.** O jogador envia uma intenção (comando). O motor valida, produz fatos (eventos) e o novo estado. `aplicar(estado, comando)` não altera o estado recebido.
- **Determinístico.** O gerador de números fica dentro do estado. Mesma configuração, mesma semente e mesmos comandos produzem o mesmo estado. Toda partida pode ser repetida.
- **Ações legais vêm do motor.** `acoesLegais(estado, jogador)` devolve tudo o que o jogador pode fazer agora, com alvos e custos. A tela não calcula regra.
- **Visão por observador.** `visao(estado, observador)` remove o que aquele jogador não pode ver. Eventos também têm visibilidade.
- **Sem texto.** O motor emite códigos e parâmetros. A tela escreve as frases, o que permite traduzir e reescrever sem tocar em regra.
- **Módulos.** O jogo-base e cada expansão são módulos com dados (custos, cartas, limites), comandos, ganchos de fase e pontuação. Uma partida declara quais módulos e qual versão usa.

## Versionamento de regras

Cada partida grava `regras: { id, versao, modulos, opcoes }` e `versaoEsquema`.

- Mudança de regra ou de número cria uma versão nova do conjunto de regras. As versões antigas continuam resolvíveis enquanto houver partida usando.
- Partida em andamento termina com a versão em que começou.
- Mudança no formato do estado incrementa `versaoEsquema` e vem acompanhada de uma função de migração testada.

## Servidor

- **Worker** recebe HTTP, valida a identidade e roteia.
- **Um Durable Object por partida** (`PartidaDO`) é a única autoridade daquela mesa. Processa um comando por vez, o que elimina corridas de revisão. Mantém as conexões WebSocket (com hibernação, para não pagar por mesa parada), o registro de comandos e instantâneos no armazenamento SQLite do próprio objeto, e alarmes para relógio de turno e ausência.
- **D1** é o catálogo global: usuários, partidas, participantes, resultados e o arquivo das partidas encerradas.
- **Identidade.** O site pode abrir sem login com `IDENTIDADE=aparelho`: uma credencial forte em cookie HttpOnly identifica o navegador, e somente seu SHA-256 fica no catálogo. O assento pertence ao aparelho/navegador; trocar de aparelho ou limpar os dados perde o lugar. Login Google via Cloudflare Access permanece implementado e religável por `IDENTIDADE=access`; configuração ausente ou inválida também exige Access. Nesse modo o assento pertence à conta. As implementações ficam atrás da interface `Identidade`.

### Modelo de dados (D1)

| Tabela | Conteúdo |
|---|---|
| `usuarios` | id, sujeito do provedor, e-mail, nome de exibição, criado em, visto em |
| `partidas` | id, código de convite, estado (`sala`, `em_jogo`, `encerrada`, `abandonada`), regras (id, versão, módulos, opções), mapa, anfitrião, datas, vencedor |
| `partida_jogadores` | partida, assento, usuário, nome na mesa, cor, resultado, pontos |
| `partida_arquivo` | partida, semente, lista de comandos, versão do esquema; gravado no encerramento para permitir repetição |

O estado vivo da partida (instantâneo e registro de comandos) fica no Durable Object, não no D1.

### Partida que não trava

- Relógio por decisão, configurável na sala. Estourou, o servidor aplica a ação padrão: recusar troca, descartar aleatoriamente, encerrar o turno.
- Presença por conexão. Jogador ausente por tempo demais é substituído por um bot até voltar.
- Reconexão retoma pelo último número de evento visto.

## Cliente

- TypeScript, Vite e React. Estado da partida num único armazém alimentado pela visão e pelos eventos do servidor.
- O mesmo motor roda no navegador para partidas locais contra bots, pela mesma interface de transporte usada online.
- Prioridade ao celular: mapa em tela cheia, ações numa folha inferior ao alcance do polegar, alvos de toque de pelo menos 44 px, nada depende de passar o mouse, respeito às áreas seguras do aparelho, uso com uma mão.
- Recursos gráficos servidos em tamanhos por densidade de tela e carregados sob demanda. Sem imagens embutidas em JavaScript.
- A arte atual é mantida.

## Fases

| Fase | Entrega | Verificação |
|---|---|---|
| 0. Fundação | Monorepo, TypeScript, testes, lint, CI, `AGENTS.md` | `npm run verificar` passa |
| 1. Motor | `packages/motor` e `packages/conteudo` com base, Bando e Contratos | Paridade com o motor herdado em milhares de partidas simuladas; propriedades de `acoesLegais` |
| 2. Servidor | `PartidaDO`, D1, identidade, relógio, reconexão | Testes de integração com várias conexões; partida completa por bots via WebSocket |
| 3. Cliente | Mesa de jogo nova, pensada para celular | Partida completa em 375×812; revisão visual |
| 4. Troca | Cliente novo vira o padrão; código herdado é removido | Partidas reais sem regressão |

## Decisões

- **Reescrever o motor em TypeScript em vez de remendar o atual.** O motor atual funciona, mas regra, número e texto estão misturados e nada é versionado. A reescrita é verificada contra o atual por testes de paridade, então o comportamento não muda por acidente.
- **Nomes do domínio iguais aos do jogo.** O código herdado usa `concreto` para Pedra, `posto` para Casa, `anomalia` para a cavalaria. O motor novo usa `pedra`, `casa`, `cavalaria`. A tabela de correspondência está em `motor.md`.
- **Durable Object por partida em vez de D1 com revisão otimista.** Uma autoridade única por mesa simplifica concorrência e permite WebSocket e relógio.
- **Cloudflare Access agora, login próprio depois.** O Access protege tudo sem código nosso. O limite de 50 pessoas serve ao alfa fechado.
- **2026-11-30 — Site aberto com identidade por aparelho, por decisão do dono.** O lugar na mesa fica no navegador; login Google preservado e religável por `IDENTIDADE=access`.
- **Código herdado fica no lugar durante a migração.** O site publicado continua funcionando enquanto o novo é construído.

# Guia para agentes

Vilas e Velas é um jogo de tabuleiro online, jogado principalmente no celular. Leia [docs/arquitetura.md](docs/arquitetura.md) antes de qualquer tarefa e [docs/motor.md](docs/motor.md) antes de tocar em regra.

## Mapa do repositório

| Caminho | O que é | Pode editar? |
|---|---|---|
| `packages/motor` | Regras do jogo, puras e determinísticas | Sim, seguindo `docs/motor.md` |
| `packages/conteudo` | Dados de regras, expansões e mapas, versionados | Sim |
| `packages/protocolo` | Formatos entre cliente e servidor | Sim |
| `packages/bots` | Jogadores automáticos | Sim |
| `apps/servidor` | Worker, Durable Object, D1 | Sim |
| `apps/web` | Cliente novo | Sim |
| `index.html`, `atlas.html`, `js/`, `expedicao/`, `online/`, `testes/`, `css/`, `assets/`, `img/`, arquivos `.js`/`.css` soltos na raiz, `scripts/build.mjs`, `scripts/servidor.mjs` | Código herdado, ainda publicado, e seus testes | **Não.** É a versão no ar e o oráculo dos testes de paridade. Só mude com pedido explícito |
| `wrangler.jsonc`, `docs/deploy.md` | Infraestrutura | Só em tarefas de infraestrutura |

## Comandos

```
npm ci
npm run sincronia     # confere a branch e as novidades da main antes de começar ou entregar
npm run verificar     # tipos, lint, testes dos pacotes novos e testes herdados. Tem de passar antes de entregar.
npm test              # todos os testes
npm run tipos         # tsc --build
npm run lint
npm run dev:web       # cliente novo em modo de desenvolvimento
npm run dev:servidor  # servidor novo em modo de desenvolvimento
npm run test:e2e      # testes da mesa no navegador
```

Node 22.13 ou superior. Sem dependência nova sem justificar na entrega.

## Skills do projeto

- `comecar-tarefa`: confere a sincronia, preserva o trabalho e prepara a branch e o pull request em rascunho.
- `converter-do-legado`: transforma mudanças feitas no código herdado para a estrutura nova.
- `mudar-regra`: orienta mudanças de regra, número, carta, mapa ou bot.
- `ver-no-celular`: confere mudanças de tela no tamanho e nas condições de uso de um celular.
- `entregar`: verifica, envia a branch e acompanha o pull request antes de declarar o trabalho pronto.

## Trabalho em paralelo

Lucas (`lb`) e Vitor VJ (`vj`) usam somente [BessasLucas/vilas-e-velas](https://github.com/BessasLucas/vilas-e-velas). Siga [docs/trabalhar-juntos.md](docs/trabalhar-juntos.md): comece com `npm run sincronia`, use branches `<iniciais>/<assunto>` e PR para `main`, com squash. Atualize a branch com `git merge origin/main`; nunca rebase nem force push. Em todo `gh pr create`, fixe `--repo BessasLucas/vilas-e-velas --base main`, pois o repositório é um fork.

Na sessão direta com o dono, use `comecar-tarefa` e `entregar` para conduzir o trabalho até o merge. Executor delegado implementa e relata ao orquestrador, sem commit, push, troca de branch ou merge. Uma instrução explícita da tarefa, inclusive proibição dessas ações, prevalece sobre as skills.

## Regras que não se negociam

1. **Regra de jogo mora no motor.** Cliente e servidor não decidem o que é permitido. O cliente oferece o que `acoesLegais` listou e desenha a `visao` que recebeu.
2. **O motor é puro.** Sem DOM, `Date`, `Math.random`, `crypto`, rede ou arquivos em `packages/motor`. Sorteio só pelo gerador guardado no estado.
3. **Número de regra é dado.** Custos, limites, quantidades, pontos e probabilidades ficam em `packages/conteudo`, nunca soltos em função.
4. **Mudou regra ou número, versão nova.** Não edite um conjunto de regras já publicado; crie a próxima versão e mantenha a anterior resolvível.
5. **Mudou o formato do estado, migração.** Incremente `versaoEsquema` e entregue `migrar` com teste.
6. **Sem texto para o jogador fora do cliente.** Motor e servidor falam em códigos e parâmetros.
7. **Nada de segredo no cliente.** O que o jogador não pode ver não sai do servidor, nem escondido num campo.
8. **Teste junto.** Mudança de comportamento chega com o teste que a demonstra. Correção de bug chega com o teste que falhava antes.
9. **Dependências apontam para dentro.** `motor` não importa de `apps/`. `apps/web` não importa de `apps/servidor`.

## Interface: celular primeiro

Toda tela é desenhada e verificada primeiro em 375×812, com toque, e só depois ampliada.

- Alvo de toque com pelo menos 44×44 px e 8 px de respiro.
- Ação principal do momento sempre visível e ao alcance do polegar, sem rolar a página. Mapa e painel de ações não disputam a rolagem.
- Nada depende de passar o mouse. Toda informação de dica tem equivalente por toque.
- Respeite `env(safe-area-inset-*)` e a barra de endereço que encolhe (`dvh`).
- Texto de leitura com pelo menos 14 px; rótulos com pelo menos 12 px.
- Todo estado de espera diz o que está sendo esperado e de quem.
- Imagens em tamanhos por densidade, carregadas sob demanda. Sem imagem embutida em JavaScript.
- Animação respeita `prefers-reduced-motion`.

## Idioma e nomes

- Código, comentários, testes, commits e documentação em português do Brasil.
- Identificadores do domínio seguem a tabela de vocabulário de `docs/motor.md` (`pedra`, `casa`, `cavalaria`...). Os nomes herdados (`concreto`, `posto`, `anomalia`...) só aparecem no código herdado e no arnês de paridade.
- Sem acento em identificador. `camelCase` para valores e funções, `PascalCase` para tipos.

## Entrega

Ao terminar uma tarefa, responda com:

1. O que foi feito, em poucas linhas.
2. Saída resumida de `npm run verificar`.
3. Decisões que você tomou e não estavam na tarefa.
4. O que ficou de fora ou incerto.

Respeite os limites da sessão definidos em “Trabalho em paralelo”; não execute publicação por estar apenas editando ou revisando uma skill.

## Como o trabalho é organizado

Um orquestrador escreve a tarefa, um executor implementa e o orquestrador revisa lendo o diff e rodando a verificação. Tarefas vêm com escopo de arquivos e critério de pronto. Se a tarefa parecer contradizer este guia ou os documentos de arquitetura, pare e relate em vez de escolher sozinho.

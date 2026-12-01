# Vilas e Velas

As regras do repositório estão em @AGENTS.md. Arquitetura em `docs/arquitetura.md`; contrato do motor em `docs/motor.md`.

As skills em `.claude/skills/` cobrem os fluxos comuns; `docs/comecar.md` é o ponto de partida para trabalhar no projeto.

Rode `npm run sincronia` no início da sessão, antes de alterar qualquer arquivo; siga `comecar-tarefa`, `entregar` e [o guia de trabalho em dupla](docs/trabalhar-juntos.md), respeitando o escopo e as proibições explícitas da tarefa.

## Antes de entregar

- Confira toda entrega: leia o diff, rode `npm run verificar` e, para interface, abra em 375×812 antes de aceitar. O PR exige checks verdes; aprovação humana não é obrigatória.
- Nada vai direto para a `main`: trabalhe numa branch e abra um pull request.
- Os arquivos herdados (`js/`, `expedicao/`, `online/`, `css/`, `index.html`) estão congelados. Mudança de regra, mapa ou bot entra em `packages/`; mudança de tela entra em `apps/web`.
- Preferências de cada pessoa (por exemplo, qual ferramenta executa o trabalho) ficam em `CLAUDE.local.md`, que não é versionado.

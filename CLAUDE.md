# Vilas e Velas

As regras do repositório estão em @AGENTS.md. Arquitetura em `docs/arquitetura.md`; contrato do motor em `docs/motor.md`.

As skills em `.claude/skills/` cobrem os fluxos comuns; `docs/comecar.md` é o ponto de partida para trabalhar no projeto.

## Antes de entregar

- Toda entrega é revisada: ler o diff, rodar `npm run verificar`, e para interface abrir em 375×812 antes de aceitar.
- Nada vai direto para a `main`: trabalhe numa branch e abra um pull request.
- Os arquivos herdados (`js/`, `expedicao/`, `online/`, `css/`, `index.html`) estão congelados. Mudança de regra, mapa ou bot entra em `packages/`; mudança de tela entra em `apps/web`.
- Preferências de cada pessoa (por exemplo, qual ferramenta executa o trabalho) ficam em `CLAUDE.local.md`, que não é versionado.

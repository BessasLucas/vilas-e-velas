---
name: converter-do-legado
description: Use quando uma mudança feita nos arquivos herdados precisar entrar na estrutura nova do Vilas e Velas.
---

# Converter do legado

Antes de começar, use `comecar-tarefa` e respeite os limites da sessão definidos em `AGENTS.md`.

1. Leia `AGENTS.md`, `docs/arquitetura.md` e `docs/motor.md`.
2. Guarde o trabalho atual numa branch, sem enviar nada para a `main`. Preserve ali cada mudança herdada antes de continuar.
3. Liste cada mudança em uma linha e marque como **regra ou número**, **mapa**, **bot** ou **tela**. Mostre a lista ao dono e pergunte, em termos do jogo, se cada efeito desejado está correto. Só programe depois da confirmação.
4. Converta cada item no lugar certo:
   - regra ou número: crie uma versão nova do conjunto em `packages/conteudo`; nunca edite uma versão publicada; teste em `packages/motor/test/regras`;
   - mapa: use `packages/conteudo/src/mapas`;
   - bot: use `packages/bots`;
   - tela: use `apps/web`, começando por celular e seguindo `docs/cliente.md`.
5. Siga `docs/regras/como-mudar-uma-regra.md` nos itens de regra, mapa e bot.
6. Devolva o herdado ao estado congelado, que é o da branch base (a branch de onde a sua saiu, normalmente `main`). As suas mudanças continuam guardadas na branch do passo 2:

   ```sh
   git checkout <branch-base> -- js expedicao online testes css index.html atlas.html
   ```

   Depois disso, `git diff <branch-base> -- js expedicao online testes css index.html atlas.html` tem de sair vazio. Se o herdado ficar diferente, os testes de paridade do motor falham.

7. Se o novo jogo tiver de se comportar diferente do herdado, registre a diferença e o motivo em `docs/regras/desvios-do-legado.md`.
8. Termine usando a skill `entregar`.

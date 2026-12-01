---
name: comecar-tarefa
description: Use ao começar ou retomar uma tarefa no Vilas e Velas, antes de editar arquivos.
---

# Começar tarefa

1. Rode `npm run sincronia` antes de editar. Leia `AGENTS.md`, `docs/arquitetura.md` e `docs/trabalhar-juntos.md`. Confira `git status`, branch, remotos e trabalho existente. Se a conferência remota do Git falhar por rede ou autenticação, relate **NÃO CONFERIDA**; não afirme que está atualizado. A ausência ou falha do `gh` só impede listar PRs e não muda o veredito do Git.
2. Respeite a sessão: executor delegado ou tarefa que proíbe commit, push ou troca de branch preserva esses limites e relata impedimentos ao orquestrador. Não execute os passos de publicação nem abra PR nesse caso. Na sessão direta com o dono, siga o fluxo abaixo.
3. Preserve alterações existentes antes de atualizar ou trocar de branch. Identifique a quem pertencem; não use reset, limpeza ou stash automático para afastar trabalho alheio. Trabalho já iniciado continua em sua branch. Se existe trabalho na `main`, crie uma branch de tarefa preservando-o antes de atualizar; não faça commit na `main`.
4. Para tarefa nova e árvore limpa, rode `git switch main`, `git pull --ff-only origin main` e `git switch -c <iniciais>/<assunto>` (`lb` para Lucas; `vj` para Vitor VJ). Se a atualização falhar, investigue antes de prosseguir. Para tarefa retomada, permaneça na branch e incorpore `origin/main` com `git merge origin/main` depois da conferência remota. Faça isso em cada sessão, inclusive em tarefas de vários dias. Nunca rebase nem force push. Se o lockfile mudou, rode `npm ci`.
5. Consulte PRs abertos com `gh pr list --repo BessasLucas/vilas-e-velas --base main` e examine os arquivos dos relacionados. O `gh` é opcional; se faltar ou falhar, relate que a lista não foi conferida e use o GitHub no navegador quando disponível. Se outro PR mexe nos mesmos arquivos, avise o dono desse trabalho antes de continuar; use linguagem do jogo para combinar o resultado. Se não conseguir avisá-lo, relate a sobreposição ao dono da sessão.
6. Abra cedo um PR em rascunho. Uma branch sem mudança nova não basta: faça primeiro um commit mínimo útil da tarefa, verificado na medida dessa mudança, e envie com `git push -u origin <branch>`. Não use commit vazio nem inclua alterações de outra pessoa no commit.
7. Reutilize um PR existente. Caso não exista, rode `gh pr create --draft --repo BessasLucas/vilas-e-velas --base main --head <branch> --title "<assunto>" --body "Pretendo <efeito desejado no jogo>."`. O repositório é um fork: nunca omita `--repo` nem `--base`. Se `gh` faltar, use o navegador e confira explicitamente repositório de destino e base. Registre o link do PR e continue a implementação; só use `entregar` quando estiver pronta.

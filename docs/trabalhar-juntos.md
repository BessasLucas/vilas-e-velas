# Trabalhar juntos

Lucas (`lb`, macOS) e Vitor VJ (`vj`, Windows) usam o Claude e o mesmo repositório: [BessasLucas/vilas-e-velas](https://github.com/BessasLucas/vilas-e-velas). A `main` é a versão compartilhada; uma branch guarda uma tarefa; um pull request (PR) apresenta essa mudança.

## Cinco regras de ouro

1. Uma tarefa por branch: `lb/<assunto>` ou `vj/<assunto>`. Nada de trabalho direto na `main`.
2. Comece com `npm run sincronia` e anuncie a intenção num PR em rascunho.
3. Traga novidades com `git merge origin/main`. Nunca rebase nem force push.
4. Quem chega por último resolve os conflitos com quem fez a outra mudança, sem apagar o trabalho alheio.
5. Entre por PR, com checks verdes e squash: os commits viram uma mudança na `main`.

## Dia a dia com o Claude

Peça “use `comecar-tarefa` para…” e descreva o efeito no jogo. O Claude preserva o trabalho existente e, numa tarefa nova, atualiza a `main` com `git pull --ff-only origin main` antes de criar a branch. Após o primeiro commit útil, abre o PR em rascunho com uma frase de intenção. Somos um fork: todo `gh pr create` fixa `--repo BessasLucas/vilas-e-velas --base main`.

Ao retomar, continue na branch e incorpore `origin/main` em cada sessão, inclusive em tarefas de vários dias. Se `package-lock.json` mudou, rode `npm ci`. Se outro PR altera os mesmos arquivos, avise seu dono antes de continuar.

Peça “use `entregar`”: atualizar, resolver conflitos, revisar, rodar `npm run verificar` e acompanhar checks e merge. Após o merge confirmado, voltar à `main`, rodar `git pull --ff-only origin main` e remover a branch se não houver trabalho por guardar. **O beta é publicado sozinho quando algo entra na `main`.**

## O que cada aviso significa

| Resultado de `npm run sincronia` | O que fazer |
|---|---|
| **EM DIA** | Comparação remota concluída: pode seguir. |
| **ATRASADA** | Preserve o trabalho, rode `git merge origin/main` na branch e confira novamente. |
| **IRREGULAR** | Leia o motivo: trabalho na `main`, `origin` errado ou outra inconsistência. Corrija preservando o trabalho. |
| **NÃO CONFERIDA** | A consulta remota do Git falhou. Recupere rede/autenticação e repita; não significa atualizada. |

O `gh` é opcional: sua ausência/falha pula a lista de PRs, sem mudar o veredito do Git. Consulte os PRs no navegador.

Conflito exige combinar mudanças. Quem chega por último pergunta ao outro dono: “Meu desconto da Casa deve valer sobre o custo novo?”. Não descarte nenhum lado sem perguntar; repita `npm run verificar` após resolver.

## Quando a proteção aparece

`npm ci` instala os ganchos locais pelo `prepare`.

| Momento | Proteção |
|---|---|
| Início da sessão Claude | Confere a sincronia. |
| Nova mensagem ao Claude | Lembra/busca novidades no máximo a cada 10 minutos; não é um timer. |
| Antes de um commit | Bloqueia commits na `main`. |
| Antes de enviar | Bloqueia destino `main`, inclusive `HEAD:main`, e branches atrasadas. |
| PR e entrada na `main` | O GitHub roda os checks `verificar` e `navegador`. |
| Merge no GitHub | A proteção configurada abaixo exige PR, checks e branch atualizada. |

Sem rede, ganchos e modo `--exigir` avisam e permitem continuar, sem atestar “EM DIA”; problemas conhecidos continuam bloqueando. O GitHub é a proteção final.

## Trocar uma cópia antiga para o repositório compartilhado

Confira `git remote -v`. Se `origin` aponta para outro lugar, preserve-o:

```sh
git remote rename origin antigo
git remote add origin https://github.com/BessasLucas/vilas-e-velas.git
git fetch origin
npm ci
npm run sincronia
```

Se `antigo` já existe, escolha outro nome. Sem `origin`, apenas adicione-o. Nada é apagado; examine históricos diferentes antes de atualizar.

## Emergência local

Se um gancho falhar, `VIVELAS_SEM_CHECK=1` permite passar com aviso. Use só no comando necessário e relate o motivo. Isso não autoriza trabalho na `main`, não contorna o GitHub e não desliga a conferência manual.

No macOS, Bash ou Zsh:

```sh
VIVELAS_SEM_CHECK=1 git commit -m "Corrige o problema descrito na tarefa"
```

No PowerShell:

```powershell
$env:VIVELAS_SEM_CHECK = "1"
try { git commit -m "Corrige o problema descrito na tarefa" }
finally { Remove-Item Env:\VIVELAS_SEM_CHECK }
```

## Proteção da main no GitHub

**O dono configura; os arquivos não ativam a proteção.** Em **Settings → Branches**, crie uma regra para `main`:

- Exija PR com **0 aprovações**: **Require approvals** desmarcado, sem exigir Code Owners nem aprovação do último envio.
- Exija os checks **`verificar`** e **`navegador`** e branch atualizada. São os nomes dos jobs; execute os workflows uma vez se não aparecerem.
- Inclua administradores: **Do not allow bypassing the above settings**. Não conceda exceções.
- Mantenha force push e exclusão da `main` desabilitados.

Em **Settings → General → Pull Requests**, permita apenas **Squash merging**, marque **Automatically delete head branches** e **Allow auto-merge** para usar `gh pr merge --squash --auto`. A exclusão automática vale para branches de tarefa. Referências oficiais: [proteção](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule) e [auto-merge](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-auto-merge-for-pull-requests-in-your-repository).

## Publicação

- **Beta (`beta.vivelas.com.br`):** o fluxo "Publicar o beta" do GitHub publica a `main` a cada entrada, depois de aplicar as migrações do banco. Juntar um pull request é publicar; ninguém precisa da senha da Cloudflare. Dá para repetir à mão em **Actions → Publicar o beta → Run workflow**.
- O fluxo usa o segredo `CLOUDFLARE_API_TOKEN` do repositório (**Settings → Secrets and variables → Actions**). Sem ele, o fluxo avisa e não publica. O token é criado na conta Cloudflare do vivelas com o modelo **Edit Cloudflare Workers**, mais a permissão **D1: Edit**, restrito a essa conta.
- **Site principal (`vivelas.com.br`):** ainda é o jogo herdado e continua manual, por decisão do dono.

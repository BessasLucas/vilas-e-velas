# Começar a trabalhar no Vilas e Velas

O repositório compartilhado é [BessasLucas/vilas-e-velas](https://github.com/BessasLucas/vilas-e-velas). Lucas e Vitor VJ trabalham nele seguindo [Trabalhar juntos](trabalhar-juntos.md), inclusive no macOS e no Windows.

## Preparar o computador

Para executar o projeto, instale:

- Git;
- Node.js 22.13 ou superior, que já inclui o npm.

O GitHub CLI (`gh`) é opcional: permite ao Claude abrir e acompanhar os pull requests pelo terminal. Se instalar, entre na sua conta com `gh auth login`; sem ele, use o GitHub no navegador. Sua ausência não impede a conferência da sincronia pelo Git.

Abra um terminal na pasta do projeto e rode:

```sh
npm ci
```

Esse comando instala exatamente as versões de ferramentas registradas no projeto e prepara os ganchos locais do Git pelo script `prepare`. Depois rode `npm run sincronia` para conferir a cópia.

## Comandos do dia a dia

| Comando | Para que serve | Quando usar |
|---|---|---|
| `npm ci` | Instala as ferramentas do projeto | Na primeira vez e quando o arquivo `package-lock.json` mudar |
| `npm run sincronia` | Confere a branch, o repositório e novidades da `main` | Ao começar ou retomar uma tarefa e antes de entregar |
| `npm run dev:web` | Abre a mesa nova em desenvolvimento | Para jogar localmente ou trabalhar na tela |
| `npm run dev:servidor` | Inicia o servidor novo | Para testar salas e partidas online |
| `npm run verificar` | Confere formato, tipos, qualidade do código e todos os testes | Antes de cada entrega |
| `npm test` | Roda todos os testes | Durante mudanças de comportamento |
| `npm run tipos` | Confere os tipos do código | Durante mudanças em TypeScript |
| `npm run lint` | Procura problemas de qualidade no código | Durante a programação |
| `npm run test:e2e` | Joga os roteiros automáticos da mesa no navegador | Depois de mudar uma tela ou um fluxo de jogo |

## Jogar na mesa nova

Rode `npm run dev:web` e abra `http://localhost:5173`. O modo **Jogar neste aparelho** funciona sozinho: não precisa iniciar o servidor.

Para testar salas e partidas online, deixe `npm run dev:web` em um terminal e `npm run dev:servidor` em outro.

## Como uma mudança chega ao jogo

1. Peça ao Claude para usar `comecar-tarefa`: conferir a sincronia e preparar uma branch `lb/<assunto>` ou `vj/<assunto>`.
2. Abra cedo um pull request em rascunho no repositório compartilhado, com destino `main`, para a outra pessoa saber o que está em andamento.
3. Faça a mudança e use `entregar`: atualizar a branch com `git merge origin/main`, conferir o diff e rodar `npm run verificar`.
4. Espere os checks `verificar` e `navegador` ficarem verdes. Resolva conflitos com quem fez a outra mudança.
5. Junte o PR com squash e confirme que entrou na `main`. Não há aprovação humana obrigatória; o agente deve conferir o trabalho antes da entrega.

O [guia de trabalho em dupla](trabalhar-juntos.md) explica os avisos, a proteção da `main` e como retomar uma tarefa sem perder trabalho.

## Onde trabalhar

As regras do jogo são aplicadas por `packages/motor`, mas custos, limites, cartas e outros números ficam como dados versionados em `packages/conteudo`. Mapas ficam em `packages/conteudo/src/mapas`, bots em `packages/bots`, a mesa nova em `apps/web` e o servidor novo em `apps/servidor`.

O jogo herdado fica em `index.html`, `atlas.html`, `js/`, `expedicao/`, `online/`, `testes/`, `css/`, `assets/` e outros arquivos antigos da raiz. Ele ainda é publicado e serve de referência para comparar o motor novo. Por isso está congelado e só pode mudar quando a tarefa pedir explicitamente.

Para mudar regra, mapa ou bot, siga [como mudar uma regra](regras/como-mudar-uma-regra.md). Para entender as decisões técnicas, leia [a arquitetura](arquitetura.md).

## Skills do projeto

- `comecar-tarefa`: prepara ou retoma uma tarefa preservando o trabalho existente.
- `converter-do-legado`: leva para a estrutura nova uma mudança feita nos arquivos antigos.
- `mudar-regra`: guia qualquer mudança de regra, custo, limite, carta, mapa ou bot.
- `ver-no-celular`: confere uma mudança de tela no tamanho real de uso do jogo.
- `entregar`: faz todas as verificações e acompanha o pull request até ficar pronto.

## Windows

Os comandos `git`, `npm` e `gh` são os mesmos no PowerShell e no terminal do macOS. A sintaxe de variáveis de ambiente muda; o guia inclui os dois exemplos. Se um script falhar apenas no Windows, copie o erro para o pull request; não declare o fluxo conferido nesse sistema sem executá-lo ali.

Instale o Git for Windows com o Git Bash, necessário para os ganchos do Claude. Se o Claude não encontrar o Bash, defina `CLAUDE_CODE_GIT_BASH_PATH` com o caminho real do `bash.exe` instalado e reabra a sessão.

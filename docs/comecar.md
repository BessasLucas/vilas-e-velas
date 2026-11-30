# Começar a trabalhar no Vilas e Velas

## Preparar o computador

Instale apenas:

- Git;
- Node.js 22.13 ou superior, que já inclui o npm.

Abra um terminal na pasta do projeto e rode:

```sh
npm ci
```

Esse comando instala exatamente as versões de ferramentas registradas no projeto.

## Comandos do dia a dia

| Comando | Para que serve | Quando usar |
|---|---|---|
| `npm ci` | Instala as ferramentas do projeto | Na primeira vez e quando o arquivo `package-lock.json` mudar |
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

1. Crie uma branch para o assunto; não trabalhe diretamente na `main`.
2. Faça a mudança e rode `npm run verificar`.
3. Envie a branch e abra um pull request.
4. Espere a automação do GitHub ficar verde.
5. Peça a revisão. A mudança só entra na `main` depois de aprovada.

## Onde trabalhar

As regras do jogo são aplicadas por `packages/motor`, mas custos, limites, cartas e outros números ficam como dados versionados em `packages/conteudo`. Mapas ficam em `packages/conteudo/src/mapas`, bots em `packages/bots`, a mesa nova em `apps/web` e o servidor novo em `apps/servidor`.

O jogo herdado fica em `index.html`, `atlas.html`, `js/`, `expedicao/`, `online/`, `testes/`, `css/`, `assets/` e outros arquivos antigos da raiz. Ele ainda é publicado e serve de referência para comparar o motor novo. Por isso está congelado e só pode mudar quando a tarefa pedir explicitamente.

Para mudar regra, mapa ou bot, siga [como mudar uma regra](regras/como-mudar-uma-regra.md). Para entender as decisões técnicas, leia [a arquitetura](arquitetura.md).

## Skills do projeto

- `converter-do-legado`: leva para a estrutura nova uma mudança feita nos arquivos antigos.
- `mudar-regra`: guia qualquer mudança de regra, custo, limite, carta, mapa ou bot.
- `ver-no-celular`: confere uma mudança de tela no tamanho real de uso do jogo.
- `entregar`: faz todas as verificações e acompanha o pull request até ficar pronto.

## Windows

Os comandos são os mesmos no PowerShell, mas a estrutura nova ainda não foi testada no Windows. Se um script falhar apenas no Windows, copie o erro para o pull request em vez de contornar o problema em silêncio.

# Vilas e Velas

## Estrutura nova

O projeto novo é dividido entre `packages/`, com regras, conteúdo, formatos e bots, e `apps/`, com servidor e mesa.
O código herdado na raiz continua publicado e serve de referência para os testes, por isso está congelado.
Mudanças novas entram em `packages/` e `apps/`, não nos arquivos herdados.
Para preparar o computador e conhecer os comandos, leia [docs/comecar.md](docs/comecar.md).
Lucas e Vitor VJ usam o repositório compartilhado [BessasLucas/vilas-e-velas](https://github.com/BessasLucas/vilas-e-velas) e o [guia para trabalhar juntos](docs/trabalhar-juntos.md).
Antes de trabalhar, leia também [AGENTS.md](AGENTS.md), que reúne as regras do repositório.

Jogo de tabuleiro em ilhas hexagonais, para navegador. Cada partida sorteia um arquipélago novo. Você funda Casas, ergue Cabeçotes, lança Barcos e disputa 12 pontos.

[Jogar Vilas e Velas](https://vilas-e-velas-sao-telmo.pink-moth-5473.chatgpt.site/)

## Jogar com amigos

Abra **Jogar com amigos**, escolha seu nome e crie uma sala. Envie o convite pelo botão **Copiar convite** ou compartilhe o código de sete caracteres. O anfitrião inicia quando houver de duas a quatro pessoas. Cada jogador controla seu próprio assento no celular ou no computador. Reabra o convite no mesmo navegador para retomar a partida. Salas expiram após 30 dias sem jogadas.

Em **Jogar neste aparelho**, você também pode jogar contra os bots ou dividir o mesmo navegador. Esse modo funciona com arquivos estáticos.

Na vista **Geral**, o contorno de cada hexágono acompanha as fronteiras onde se constroem estradas e barcos. Use **Território** para se aproximar. Os pontos embaixo dos números indicam quantas das 36 combinações de dois dados produzem naquele terreno. Os ícones de recursos do mapa também aparecem nas cartas e durante a coleta.

Cada partida sorteia também um estilo de arquipélago: Mar Aberto, Terra Firme, Ilhas Irmãs, Cordilheira, Passagem ou Sertão. Em **Configurar mesa** dá para fixar um deles. Na estrutura nova, os estilos ficam em `packages/conteudo/src/mapas`.

A configuração mostra uma prévia do mapa, com botão para sortear outro e um código: quem digitar o mesmo código, tamanho e estilo joga no mesmo mapa. Os bots têm três níveis: o fácil erra de propósito, e o difícil simula as próximas rodadas antes de cada jogada e de cada troca. Durante a partida, a aba **Registro** mostra quantas vezes saiu cada número nos dados, e a última construção do turno pode ser desfeita enquanto nada mais for feito.

## Como jogar no seu computador

No Windows, abra o PowerShell na pasta do projeto e rode:

```powershell
powershell -ExecutionPolicy Bypass -File .\servidor.ps1 -Raiz . -Porta 8123
```

Depois abra `http://localhost:8123` no navegador. Qualquer outro servidor de arquivos estáticos também serve.

Para desenvolver o modo de salas, use Node.js 22.13 ou superior. Rode `npm ci`, `npm test` e `npm run dev`. O servidor em `http://127.0.0.1:8123` usa SQLite em `.vivelas-local/`. A versão hospedada mantém os assentos e as jogadas em D1.

## Onde fica o jogo herdado

| Arquivo | O que tem |
|---|---|
| `index.html` | Página, regras resumidas e desenhos vetoriais |
| `css/estilo.css` | Estilos de base da interface |
| `js/tabuleiro.js` | Gerador do mapa (ilhas, mar, portos) |
| `js/regras.js` | Regras, custos, cartas, módulos Bando e Contratos |
| `js/bot.js` | Jogadores automáticos |
| `js/interface.js` | Tela: mapa, painéis, cliques, animações |
| `expedicao/` | Renderização do tabuleiro, navegação, probabilidade, símbolos e colheita |
| `assets/` | Paisagens, fronteiras, construções e formações da cavalaria |
| `atlas.html` | Atlas de São Telmo, com os cenários para explorar |
| `online/` | Servidor das salas, comandos de jogo, projeções privadas e esquema do banco |

## Como contribuir sem sobrepor o trabalho de ninguém

Comece com `npm run sincronia` e use uma branch `lb/<assunto>` ou `vj/<assunto>`. Abra cedo um pull request em rascunho; atualize a branch com `git merge origin/main` e entregue por squash após os checks `verificar` e `navegador` passarem. Aprovação humana não é obrigatória.

Como este repositório é um fork, todo `gh pr create` precisa de `--repo BessasLucas/vilas-e-velas --base main`. O [guia para trabalhar juntos](docs/trabalhar-juntos.md) explica a rotina, os avisos automáticos e como resolver conflitos com a outra pessoa.

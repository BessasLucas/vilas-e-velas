# Vilas e Velas

Jogo de tabuleiro em ilhas hexagonais, para navegador. Cada partida sorteia um arquipélago novo; você funda Casas, ergue Cabeçotes, lança Barcos e disputa 12 pontos contra bots ou outras pessoas no mesmo computador.

Feito só com HTML, CSS e JavaScript: não precisa instalar nem compilar nada.

## Como jogar no seu computador

No Windows, abra o PowerShell na pasta do projeto e rode:

```powershell
powershell -ExecutionPolicy Bypass -File .\servidor.ps1 -Raiz . -Porta 8123
```

Depois abra `http://localhost:8123` no navegador. Qualquer outro servidor de arquivos estáticos também serve.

## Onde fica cada coisa

| Arquivo | O que tem |
|---|---|
| `index.html` | Página, regras resumidas e desenhos vetoriais |
| `css/estilo.css` | Toda a aparência |
| `js/tabuleiro.js` | Gerador do mapa (ilhas, mar, portos) |
| `js/regras.js` | Regras, custos, cartas, módulos Bando e Contratos |
| `js/bot.js` | Jogadores automáticos |
| `js/interface.js` | Tela: mapa, painéis, cliques, animações |
| `img/cenario/` | Terrenos e o Ladrão, recortados da arte do jogo |

## Como contribuir sem sobrepor o trabalho de ninguém

Ninguém escreve direto na branch `main`. Toda mudança entra por *pull request*:

1. Atualize a sua cópia: `git pull` na `main`.
2. Crie uma branch para a sua mudança: `git switch -c minha-mudanca`.
3. Faça as alterações e confira o jogo no navegador.
4. Envie: `git push -u origin minha-mudanca` e abra um pull request no GitHub.
5. Outra pessoa revisa e aprova; só então a mudança entra na `main`.

Se duas pessoas mexerem no mesmo trecho, o GitHub avisa do conflito e nada é apagado: o histórico guarda todas as versões.

Mais detalhes em [CONTRIBUTING.md](CONTRIBUTING.md).

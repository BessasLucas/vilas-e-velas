# QA responsivo

Inicie a aplicação local com `npm ci` e `PORT=8125 npm run dev`. Use a URL indicada pelo servidor. O Playwright e o Chromium são ferramentas de QA instaladas separadamente. Os scripts foram verificados com Node.js 24 e Playwright 1.62.1.

Em outro terminal, na raiz do repositório:

```sh
export QA_BASE_URL=http://127.0.0.1:8125/

# Opcional quando o Playwright está em um ambiente separado.
export PLAYWRIGHT_MODULE_PATH=/caminho/do/node_modules/playwright

# O motor vem do diretório atual por padrão.
export GAME_REPO_ROOT="$PWD"

# Os relatórios e as imagens ficam em .qa-responsivo por padrão.
export QA_OUTPUT_DIR="$PWD/.qa-responsivo"

for suite in responsivo gestos dialogos areas-seguras develops research session-menus fronteiras online-real; do
  node "scripts/qa/qa-$suite.cjs" || exit 1
done
```

- `responsivo` cobre 14 tamanhos de viewport, seis recursos, Develops, dados do Bando, mão em paisagem, pesquisa, Safra, Vento e avanço do bot.
- `gestos` cobre botões de zoom, pinça e arraste por toque e mouse, teclado, custos e rotação.
- `dialogos` e `areas-seguras` cobrem galerias, consultas, Guia, configurações, confirmação, toque, foco e margens assimétricas. Os estilos vêm da aplicação servida.
- `develops` e `research` cobrem elegibilidade e privacidade, pagamento com Ouro, cópias agrupadas, índice após reordenação e preservação de foco e rolagem quando a consulta muda durante um snapshot.
- `session-menus` cobre reinício, save local, isolamento da prévia e saída/retomada online com resposta atrasada.

- `fronteiras` cobre 740×501, 800×501, 1000×501, 1000×600, contagens de dois dígitos em 320×568, abas após rolagem e áreas seguras de passagem/fim.
- `online-real` cria uma sala de teste no backend local original, usa dois contextos independentes, completa a fundação e valida sincronização, privacidade e saída/retomada. Execute somente contra seu servidor local: este teste grava uma sala no banco local `.vivelas-local`.

Os scripts usam `?previa=baralho` e contextos Chromium isolados com toque emulado. Exceto `online-real`, os cenários online recebem projeções do motor ou uma API controlada. Safari/iOS e Android físicos, as bordas do navegador e os recortes do aparelho precisam de validação em dispositivo. As margens seguras são simuladas com variáveis CSS.

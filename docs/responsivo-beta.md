# Interface responsiva no beta

O beta publica o cliente React de `main`. A proposta visual de `feat/baralho-sao-telmo` foi adaptada para `apps/web`, preservando as regras e os fluxos atuais desse cliente.

## Interface

- As 16 ilustrações originais foram preservadas byte a byte. Barro usa tijolos e os mesmos símbolos oficiais aparecem na mão, no mapa e nos custos.
- Em paisagem até 500 px de altura, o mapa fica à esquerda, recursos em 3×2 à direita e os comandos ficam acima do painel com rolagem interna. Em retrato, a altura do mapa se ajusta sem um mínimo artificial de 650 px.
- As consultas usam arte à esquerda em paisagem, texto rolável e Voltar/Confirmar sempre visíveis, inclusive com recortes seguros assimétricos.
- Develops aparecem agrupadas por tipo; ausentes, novas e passivas continuam consultáveis. Relíquia não oferece ativação. A confirmação usa a cópia elegível da visão atual.
- Pesquisas mostram custo e efeito da edição da partida, exigem confirmação e não oferecem recompra. O pagamento, inclusive substituição por Ouro, continua sendo feito pelo motor.
- Cabeçalho oferece Guia, Som e Configurações local/Sair online. O Guia devolve o foco ao mapa ao consultar Meus números. Sair/Reiniciar têm confirmação; o reinício local reutiliza as opções reais da sessão.
- O mapa mantém arraste, pinça e alvos acessíveis. O teclado oferece setas, +/− e 0 para alternar entre arquipélago e região útil.

O motor, os bots, o servidor, o protocolo multiplayer e o legado congelado não foram alterados. A fonte de disponibilidade e confirmação continua sendo a visão e `acoesLegais`. A integração não migra saves ou preferências do cliente legado para o React.

## Validação reproduzível

```sh
npm ci
npm run verificar
npm run build
npm run build:web
npm run test:e2e
npm run test:e2e -- --grep responsivo
```

`npm run verificar` abrange formato, TypeScript, ESLint, testes do motor/cliente/servidor, imagens, legado e fluxo Git. A suíte de navegador inclui partidas completas local e online, reconexão, negociação e desfazer pelos controles.

A matriz responsiva usa Chromium com toque, uma partida do motor com seis recursos e Develops, e mede 320×568, 360×640, 360×800, 375×812, 390×844, 768×1024, 568×320, 667×375, 740×360, 844×390, 915×412, 1024×600, 1024×768, 1366×768 e 1920×1080. Os 29 casos verificam arte, custos sem corte, alvos de 44 px, agrupamento, índice atual, Ouro, privacidade, rotação, foco/leitura, gestos, três dados do Bando, nomes longos, Guia, saída/reinício e recortes laterais 44/0, 44/44 e 0/44.

As páginas `test/cenarios.html` e `test/responsivo-fixture.html` existem somente no servidor de desenvolvimento. Não fazem parte da build publicada. As referências visuais da mesa ficam em `apps/web/test/referencias`; capturas e traces das execuções também são guardados pelo CI.

A evidência é de Chromium emulado. Não houve validação em Safari/iOS, Android físico, recortes ou barras móveis reais. Os testes online usam o Worker local do projeto e contextos independentes de navegador.

## Publicação

O PR precisa ter base `main`, com os checks `verificar` e `navegador` aprovados. Após o squash, o workflow `Publicar o beta` publica `https://beta.vivelas.com.br`. É necessário conferir que a etapa de publicação executou, além do resultado verde, e validar o HTML/assets e a interface no domínio. A prévia local não comprova essa publicação.

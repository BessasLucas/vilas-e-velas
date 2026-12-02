# Interface responsiva de Vilas e Velas

A integração parte de `feat/baralho-sao-telmo` em `e977cae732fef237af8c81130b9542a9c4b81d90`. As mudanças se limitam à apresentação, preservação de leitura na consulta, documentação e testes da interface.

Em paisagem de pouca altura (largura a partir de 520 px, altura até 500 px), o mapa fica à esquerda e os seis recursos ficam em uma grade 3×2 à direita. Develops e a ação do turno permanecem visíveis; o painel de comandos rola internamente. As consultas distribuem arte e texto lado a lado, mantendo Voltar e Jogar/Pesquisar acessíveis. Os recuos seguros são aplicados ao tabuleiro, diálogos e telas de passagem/fim, inclusive quando esquerda e direita têm valores diferentes.

O mínimo artificial de 650 px foi removido. A linha do mapa pode encolher em telas até 1000 px; as contagens com dois dígitos continuam legíveis em 320×568. As abas reservam espaço para os seus rótulos, mesmo com as cinco opções do Bando, e conservam o alvo de 44 px após rolagem. Atualizações da consulta mantêm Detalhes, foco e a rolagem externa ou interna, conforme o layout.

As 16 artes, cores e símbolos oficiais foram preservados. Motor, backend, protocolo multiplayer e navegação do mapa não foram alterados. Consultar e confirmar continuam ações distintas; cartas ausentes/novas/passivas, agrupamento, índice elegível atual, pesquisa com Ouro, privacidade e confirmações de saída/reinício seguem os contratos anteriores.

**Validação reproduzível**

Execute `npm test`, `npm run build` e os nove scripts documentados em [scripts/qa/README.md](../scripts/qa/README.md). O Playwright é uma ferramenta de QA externa, sem dependência adicional no jogo.

| Grupo | Viewports |
| --- | --- |
| Retrato | 320×568, 360×640, 360×800, 390×844, 768×1024 |
| Paisagem | 568×320, 667×375, 740×360, 844×390, 915×412, 1024×600 |
| Tablet, notebook e desktop | 1024×768, 1366×768, 1920×1080 |
| Fronteiras adicionais | 740×501, 800×501, 1000×501, 1000×600 |

Os scripts cobrem consulta sem mutação, confirmação, toque no hexágono depois de fechar, custos/pagamento com Ouro, indisponibilidade e passividade, três dados do Bando, nomes longos, zoom, pinça, arraste, teclado, rotação, menus, atualização real do DOM com leitura preservada e margens assimétricas. O teste `online-real` abre dois contextos independentes contra o servidor original Node/SQLite para criar uma sala, completar a fundação, sincronizar turnos e conferir privacidade, saída e retomada.

**Prévia**

```sh
npm ci
PORT=8125 npm run dev
```

Abra `http://127.0.0.1:8125/?previa=baralho`. A fixture usa a partida e o motor reais, com seis recursos e várias Develops; não sobrescreve o save normal. Abra `/` para uma partida local nova ou uma sala no backend local.

**Limites da evidência**

Os cenários usam Chromium desktop com toque emulado. Eles não comprovam Safari/iOS, Android físico, barras móveis, teclado virtual ou recortes reais de aparelhos. As safe areas são simuladas por variáveis CSS. A sala real foi testada no backend local original; não foi realizado teste de latência ou carga com usuários externos no ambiente hospedado.

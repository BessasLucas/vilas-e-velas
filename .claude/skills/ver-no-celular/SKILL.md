---
name: ver-no-celular
description: Use quando uma mudança afetar qualquer tela, interação ou fluxo visual da mesa nova do Vilas e Velas.
---

# Ver no celular

1. Leia a seção “Interface: celular primeiro” de `AGENTS.md` e `docs/cliente.md`.
2. Em dois terminais, rode `npm run dev:servidor` e `npm run dev:web`. Abra `http://localhost:5173` em 375×812, pelo modo de dispositivo do navegador ou pela ferramenta de navegador disponível.
3. Confira com toque:
   - alvos de pelo menos 44×44 px, com 8 px de respiro;
   - ação principal visível e ao alcance do polegar, sem rolar a página;
   - mapa e painel sem disputar a rolagem;
   - toda dica acessível por toque, sem depender do mouse;
   - áreas seguras e altura `dvh` respeitadas;
   - texto de leitura com 14 px ou mais e rótulos com 12 px ou mais;
   - espera dizendo o que falta e de quem;
   - imagens por densidade, sob demanda e fora do JavaScript;
   - animação reduzida com `prefers-reduced-motion`.
4. Rode `npm run test:e2e`. Na primeira vez, se o Chromium ainda não estiver instalado, rode `npx playwright install chromium` e repita o teste.
5. Se não houver como abrir um navegador, diga isso claramente ao dono e peça que ele confira a tela em 375×812. Não declare a tela conferida.
6. Termine usando a skill `entregar`.

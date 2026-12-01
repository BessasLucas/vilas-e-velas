---
name: mudar-regra
description: Use quando houver pedido de mudança de regra, custo, limite, carta, mapa ou bot no Vilas e Velas.
---

# Mudar regra

Antes de começar, use `comecar-tarefa` e respeite os limites da sessão definidos em `AGENTS.md`.

1. Leia `AGENTS.md`, `docs/motor.md` e `docs/regras/como-mudar-uma-regra.md`.
2. Confirme com o dono, em linguagem de jogo, o resultado esperado. Pergunte, por exemplo, “quanto passa a custar a Casa?” ou “o que o bot deve escolher nesta situação?”, sem pedir nomes de arquivos ou detalhes de código.
3. Antes de programar, aplique as regras 3, 4, 5 e 8 de `AGENTS.md`:
   - números ficam nos dados de `packages/conteudo`;
   - regra ou número novo cria uma versão nova, sem alterar versão publicada;
   - formato de estado novo exige nova `versaoEsquema`, migração e teste;
   - toda mudança de comportamento vem com o teste que a demonstra.
4. Siga o passo a passo e os exemplos de `docs/regras/como-mudar-uma-regra.md`; use `docs/motor.md` como contrato.
5. Se duas branches criaram a mesma próxima versão (por exemplo, ambas adicionaram `classico-v3.ts`), quem entrega por último incorpora `origin/main`, mantém a versão recebida intacta e renumera a própria mudança para a próxima versão livre. Ajuste o identificador, o registro de versões e os testes; não sobrescreva a edição que já entrou. Combine com o dono, em termos do jogo, como as duas mudanças devem funcionar juntas.
6. Termine usando a skill `entregar`.

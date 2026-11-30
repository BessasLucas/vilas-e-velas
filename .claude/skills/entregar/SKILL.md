---
name: entregar
description: Use antes de dizer que qualquer mudança no Vilas e Velas está pronta, concluída ou entregue.
---

# Entregar

1. Leia o diff e confirme que só os arquivos da tarefa mudaram.
2. Rode `npm run verificar` inteiro. Ele precisa passar; guarde e cole no relato o resumo dos tipos, lint e testes. Se houver tela, use antes a skill `ver-no-celular`.
3. Nunca envie trabalho direto para a `main`. Use uma branch `vj/<assunto>` ou troque `vj` pelas iniciais de quem está trabalhando.
4. Faça um commit com mensagem curta em português e envie a branch com `git push -u origin <branch>`.
5. Abra o pull request com `gh pr create`. Se `gh` não estiver disponível, use o link para abrir o pull request que o `git push` imprimir.
6. Espere a automação do GitHub ficar verde. Se falhar, corrija na mesma branch, rode `npm run verificar`, envie e espere novamente.
7. Relate ao dono, em linguagem simples: o que mudou no jogo, o resumo da verificação, qualquer decisão tomada além do pedido e o que ficou de fora ou incerto.

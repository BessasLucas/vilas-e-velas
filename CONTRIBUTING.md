# Como contribuir

## Regras do repositório

- A `main` é sempre a versão jogável. Ela é protegida: só recebe mudanças por pull request aprovado.
- Uma branch por assunto, com nome curto: `regra-ladrao`, `visual-portos`, `bot-defesa`.
- Antes de começar, traga a `main` atualizada (`git pull`). Antes de abrir o pull request, traga de novo (`git pull origin main`) e resolva os conflitos na sua branch.
- Nunca use `git push --force` na `main`.

## Antes de abrir o pull request

1. Abra o jogo e jogue pelo menos a preparação e algumas rodadas.
2. Confira que o console do navegador (F12) não mostra erros.
3. Se mudou custos, cartas ou regras, diga no pull request o que mudou e por quê: isso mexe no equilíbrio do jogo.

## Onde mexer

- Regras e números: `js/regras.js` (os custos ficam em `CUSTOS`, os nomes em `NOMES`).
- Mapa: `js/tabuleiro.js` (formatos em `FORMATOS`).
- Aparência: `css/estilo.css` e `js/interface.js`.

Os nomes internos do código são antigos e não devem ser renomeados à toa: `concreto` é a Pedra, `minerio` o Barro, `cereal` o Feno, `flora` a Madeira, `comida` a Ovelha, `posto` a Casa, `cidadela` o Cabeçote, `nave` o Barco e `anomalia` o Ladrão.

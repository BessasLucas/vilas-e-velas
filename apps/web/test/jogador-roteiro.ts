import { criarBot } from '@vivelas/bots';
import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';

/** Sorteio do roteiro, independente das sementes e de qualquer segredo da partida. */
export function criarJogadorDoRoteiro(): (vista: Visao, acoes: AcaoLegal[]) => Comando {
  const bot = criarBot({ nivel: 'normal' });
  let sorteio = 0x51f15e;
  return (vista, acoes) =>
    bot.decidir(
      vista,
      vista.fase === 'preparacao' && acoes[0]?.tipo === 'colocarLigacaoInicial'
        ? // A folha de fundação abre a primeira modalidade oferecida pelo motor.
          // O roteiro escolhe o melhor lugar nessa modalidade que já está na tela.
          [acoes[0]]
        : acoes,
      () => {
        sorteio = (Math.imul(sorteio, 1664525) + 1013904223) >>> 0;
        return sorteio / 0x100000000;
      },
    );
}

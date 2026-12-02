import { congelar } from '../imutavel.js';
import type { ConjuntoRegras } from '../tipos.js';
import { classicoV2 } from './classico-v2.js';

/**
 * Terceira edição: a ordem dos jogadores é sorteada nos dados. Cada um rola; a maior soma
 * começa a fundação e a partida, e a ordem segue a da mesa a partir dele.
 */
export const classicoV3: ConjuntoRegras = congelar({
  ...classicoV2,
  versao: 3,
  definicoes: {
    ...classicoV2.definicoes,
    base: {
      ...classicoV2.definicoes.base,
      preparacao: { ...classicoV2.definicoes.base.preparacao, sorteioOrdem: true },
    },
  },
});

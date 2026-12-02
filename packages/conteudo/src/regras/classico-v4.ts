import { congelar } from '../imutavel.js';
import type { ConjuntoRegras } from '../tipos.js';
import { classicoV3 } from './classico-v3.js';

/**
 * Quarta edição: mapas com mais pontos bons para fundar. O gerador refaz o arquipélago até
 * ter pontos que tocam três terrenos produtivos de recursos diferentes, com números de
 * chance razoável; a Cordilheira cresce em faixas largas em vez de fios de um hexágono.
 */
export const classicoV4: ConjuntoRegras = congelar({
  ...classicoV3,
  versao: 4,
  definicoes: {
    ...classicoV3.definicoes,
    base: {
      ...classicoV3.definicoes.base,
      qualidadeMapa: {
        pontosBonsMinimos: { pequeno: 5, medio: 6, grande: 9 },
        chanceMinima: 10,
        tentativas: 40,
        ajustesEstilo: { cordilheira: { expoenteFronteira: 1 } },
      },
    },
  },
});

import { congelar } from '../imutavel.js';
import type { ConjuntoRegras } from '../tipos.js';
import { classicoV1 } from './classico-v1.js';

/** Segunda edição: pesquisas passam a custar cinco recursos. */
export const classicoV2: ConjuntoRegras = congelar({
  ...classicoV1,
  versao: 2,
  definicoes: {
    ...classicoV1.definicoes,
    base: {
      ...classicoV1.definicoes.base,
      tecnologias: {
        engenharia: { custo: { pedra: 2, barro: 3 } },
        abrigos: { custo: { barro: 2, feno: 2, ovelha: 1 } },
        mercado: { custo: { pedra: 2, madeira: 3 } },
        batedores: { custo: { feno: 3, pedra: 2 } },
      },
    },
  },
});

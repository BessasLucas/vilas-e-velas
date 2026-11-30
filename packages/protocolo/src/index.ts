export * from './tipos.js';
export * from './validacao.js';

import type { Visao } from '@vivelas/motor';
import type { VisaoDinamica } from './tipos.js';

/** A projeção já deve ter passado por visao(estado, observador) no motor. */
export function separarVisao(entrada: Visao): {
  geografia: Visao['geografia'];
  visao: VisaoDinamica;
} {
  const { geografia, sementeMapa, ...visao } = entrada;
  void sementeMapa;
  return { geografia, visao };
}

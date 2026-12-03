export type * from './tipos.js';
export * from './recursos.js';
export * from './mapas/index.js';
export { classicoV1 } from './regras/classico-v1.js';
export { classicoV2 } from './regras/classico-v2.js';
export { classicoV3 } from './regras/classico-v3.js';
export { classicoV4 } from './regras/classico-v4.js';

import { classicoV1 } from './regras/classico-v1.js';
import { classicoV2 } from './regras/classico-v2.js';
import { classicoV3 } from './regras/classico-v3.js';
import { classicoV4 } from './regras/classico-v4.js';
import type { ConjuntoRegras } from './tipos.js';

export const versaoPacote = '0.0.0';
const registroRegras: Readonly<Record<string, Readonly<Record<number, ConjuntoRegras>>>> = {
  classico: { 1: classicoV1, 2: classicoV2, 3: classicoV3, 4: classicoV4 },
};

/** Versões publicadas permanecem resolvíveis; a cópia isola o registro de alterações externas. */
export function resolverRegras(referencia: { id: string; versao: number }): ConjuntoRegras {
  const regras = Object.hasOwn(registroRegras, referencia.id)
    ? registroRegras[referencia.id]?.[referencia.versao]
    : null;
  if (!regras) throw new Error('regrasDesconhecidas');
  return JSON.parse(JSON.stringify(regras)) as ConjuntoRegras;
}
/** Única resolução da edição para partidas novas; estados persistidos usam a versão gravada. */
export function resolverRegrasAtuais(id: string): ConjuntoRegras {
  if (!Object.hasOwn(registroRegras, id)) throw new Error('regrasDesconhecidas');
  const versao = Math.max(...Object.keys(registroRegras[id]!).map(Number));
  return resolverRegras({ id, versao });
}
export { CORES_ASSENTOS, BRASOES_ASSENTOS } from './aparencia.js';

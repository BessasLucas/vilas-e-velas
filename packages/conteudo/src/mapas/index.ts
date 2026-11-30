import { congelar } from '../imutavel.js';
import type { DefinicaoMapa } from '../tipos.js';
export { estilosMapaV1, resolverEstiloMapa } from './estilos-v1.js';

const parametrosComuns = {
  versao: 1,
  tamanho: 58,
  tamanhoIlhota: 2,
  pesosTerreno: { madeira: 1.15, barro: 1.1, feno: 1, ovelha: 0.95, pedra: 0.85 },
  sequenciaNumeros: [6, 8, 5, 9, 4, 10, 3, 11, 5, 9, 4, 10, 6, 8, 3, 11, 2, 12],
  numerosFortes: [6, 8],
  tentativasNumeros: 400,
  tentativasIlhas: 80,
  tentativasSementes: 40,
  distanciaMinimaSementes: 3,
  tamanhoMinimoIlha: 3,
  pesoMinimoIlha: 0.75,
  variacaoPesoIlha: 0.5,
  deslocamentoEntreposto: 0.55,
};

export const mapasV1: Record<'pequeno' | 'medio' | 'grande', DefinicaoMapa> = congelar({
  pequeno: {
    ...parametrosComuns,
    id: 'pequeno',
    raio: 4,
    terra: 24,
    ilhas: 2,
    ilhotas: 1,
    desertos: 2,
    entrepostos: 4,
  },
  medio: {
    ...parametrosComuns,
    id: 'medio',
    raio: 4,
    terra: 32,
    ilhas: 3,
    ilhotas: 2,
    desertos: 3,
    entrepostos: 5,
  },
  grande: {
    ...parametrosComuns,
    id: 'grande',
    raio: 5,
    terra: 46,
    ilhas: 4,
    ilhotas: 2,
    desertos: 2,
    entrepostos: 7,
  },
});

/** Retorna uma cópia: o consumidor não pode alterar a definição das partidas seguintes. */
export function resolverMapa(referencia: { id: string; versao?: number }): DefinicaoMapa {
  if ((referencia.versao ?? 1) !== 1 || !Object.hasOwn(mapasV1, referencia.id))
    throw new Error('mapaDesconhecido');
  return JSON.parse(
    JSON.stringify(mapasV1[referencia.id as keyof typeof mapasV1]),
  ) as DefinicaoMapa;
}

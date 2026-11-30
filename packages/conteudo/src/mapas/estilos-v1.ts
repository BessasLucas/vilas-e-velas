import { congelar } from '../imutavel.js';
import type { DefinicaoEstiloMapa, EstiloMapa } from '../tipos.js';

const comuns = {
  versao: 1,
  ilhas: 0,
  ilhotas: 0,
  desertos: 0,
  minIlhas: 1,
  maxIlhas: 9,
  minIlhotas: 1,
  principal: 1,
  iguais: false,
  expoenteFronteira: 2,
  ilhotasNoMeio: false,
  desertoJunto: false,
};

/** A ordem integra o sorteio publicado; os IDs não carregam apresentação. */
export const estilosMapaV1: Record<EstiloMapa, DefinicaoEstiloMapa> = congelar({
  marAberto: { ...comuns, id: 'marAberto' },
  terraFirme: { ...comuns, id: 'terraFirme', principal: 3.4 },
  ilhasIrmas: {
    ...comuns,
    id: 'ilhasIrmas',
    ilhas: 1,
    ilhotas: -1,
    iguais: true,
    expoenteFronteira: 4,
  },
  cordilheira: { ...comuns, id: 'cordilheira', expoenteFronteira: -3 },
  passagem: {
    ...comuns,
    id: 'passagem',
    maxIlhas: 2,
    ilhotas: 1,
    ilhotasNoMeio: true,
    iguais: true,
  },
  sertao: {
    ...comuns,
    id: 'sertao',
    ilhas: -1,
    minIlhas: 2,
    desertos: 1,
    principal: 2.4,
    desertoJunto: true,
  },
});

export function resolverEstiloMapa(id: string): DefinicaoEstiloMapa {
  if (!Object.hasOwn(estilosMapaV1, id)) throw new Error('estiloDesconhecido');
  return JSON.parse(JSON.stringify(estilosMapaV1[id as EstiloMapa])) as DefinicaoEstiloMapa;
}

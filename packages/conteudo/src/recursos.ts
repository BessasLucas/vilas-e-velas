import { congelar } from './imutavel.js';
import type { Recurso, RecursoBasico, TipoTerreno } from './tipos.js';

export const recursosBasicos: RecursoBasico[] = congelar([
  'pedra',
  'barro',
  'feno',
  'madeira',
  'ovelha',
]);
export const recursos: Recurso[] = congelar([...recursosBasicos, 'ouro']);
export const terrenoPorRecurso: Record<Recurso, TipoTerreno> = congelar({
  pedra: 'pedreira',
  barro: 'barreiro',
  feno: 'campina',
  madeira: 'floresta',
  ovelha: 'pasto',
  ouro: 'garimpo',
});
export const recursoPorTerreno: Record<TipoTerreno, Recurso | null> = congelar({
  pedreira: 'pedra',
  barreiro: 'barro',
  campina: 'feno',
  floresta: 'madeira',
  pasto: 'ovelha',
  garimpo: 'ouro',
  deserto: null,
});

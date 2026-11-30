/**
 * Operações pequenas e puras usadas para validar estados e migrações.
 * Centraliza os predicados sem conhecer versões, geografia ou fatias.
 */
import { recursos } from '@vivelas/conteudo';

export type Registro = Record<string, unknown>;
export type Validador = (valor: unknown) => boolean;
export const objeto = (v: unknown): v is Registro =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
export const inteiro = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export const positivo = (v: unknown): v is number => inteiro(v) && v > 0;
export const uint32 = (v: unknown): v is number => inteiro(v) && v <= 0xffffffff;
export const booleano = (v: unknown): v is boolean => typeof v === 'boolean';
export const texto = (v: unknown): v is string => typeof v === 'string';
export const lista = (v: unknown, validar: Validador): v is unknown[] =>
  Array.isArray(v) && v.every(validar);
export const unico = (v: unknown[]): boolean => new Set(v).size === v.length;
export const conhecido = (v: unknown, valores: readonly string[]): v is string =>
  texto(v) && valores.includes(v);
export const mao = (v: unknown): boolean =>
  objeto(v) &&
  Object.entries(v).every(([recurso, n]) => conhecido(recurso, recursos) && inteiro(n));

export function exigir(condicao: unknown): asserts condicao {
  if (!condicao) throw new Error('estadoInvalido');
}

export function registro(v: unknown): Registro {
  exigir(objeto(v));
  return v;
}

export function porJogador(
  v: unknown,
  ids: Set<number>,
  validar: Validador,
  completo = true,
): boolean {
  if (!objeto(v) || (completo && Object.keys(v).length !== ids.size)) return false;
  return Object.entries(v).every(
    ([chave, dado]) => String(Number(chave)) === chave && ids.has(Number(chave)) && validar(dado),
  );
}

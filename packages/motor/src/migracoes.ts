import { copiar, criarContexto, jsonValido } from './nucleo.js';
import type { Estado } from './tipos.js';
import { validarEsquema1 } from './migracoes-validacao.js';
import { exigir, positivo, registro } from './migracoes-validadores.js';
import type { Registro } from './migracoes-validadores.js';

function exigirJson(v: unknown): void {
  try {
    exigir(jsonValido(v));
  } catch {
    throw new Error('estadoInvalido');
  }
}

export interface Migracao {
  de: number;
  para: number;
  transformar(estado: Registro): Registro;
}
/** A corrente valida JSON antes de copiar e em cada saída, sem apagar dados inválidos. */
export function migrarEmCadeia(
  entrada: unknown,
  versaoDestino: number,
  migracoes: readonly Migracao[],
): Registro {
  exigirJson(entrada);
  let estado = copiar(registro(entrada));
  let versao = estado.versaoEsquema;
  if (!positivo(versaoDestino) || !positivo(versao) || versao > versaoDestino)
    throw new Error('versaoEsquemaInvalida');
  while (versao < versaoDestino) {
    const passos = migracoes.filter((m) => m.de === versao && m.para === versao + 1);
    if (passos.length !== 1) throw new Error('migracaoAusenteOuAmbigua');
    const proximo = passos[0]!.transformar(estado);
    exigirJson(proximo);
    estado = registro(proximo);
    versao++;
    if (estado.versaoEsquema !== versao) throw new Error('migracaoNaoAvancou');
  }
  return copiar(estado);
}

export function migrar(estadoAntigo: unknown): Estado {
  const estado = migrarEmCadeia(estadoAntigo, 1, []);
  try {
    validarEsquema1(estado);
    criarContexto(estado as unknown as Estado);
  } catch {
    throw new Error('estadoInvalido');
  }
  return estado as unknown as Estado;
}

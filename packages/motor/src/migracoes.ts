import { copiar, criarContexto, jsonValido } from './nucleo.js';
import type { Estado } from './tipos.js';
import { validarEsquema1, validarEsquema2, validarEsquema3 } from './migracoes-validacao.js';
import { resolverRegras } from '@vivelas/conteudo';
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
  const estado = migrarEmCadeia(estadoAntigo, 3, [
    {
      de: 1,
      para: 2,
      transformar(antigo) {
        validarEsquema1(antigo);
        const mapa = registro(antigo.mapa);
        const modulos = registro(antigo.modulos);
        const regras = registro(antigo.regras);
        const dados = resolverRegras({ id: regras.id as string, versao: regras.versao as number })
          .definicoes.base.dados;
        return {
          ...antigo,
          versaoEsquema: 2,
          mapa: {
            ...mapa,
            opcoes: {
              ...(mapa.opcoes === undefined ? {} : registro(mapa.opcoes)),
              estilo: 'marAberto',
            },
          },
          geografia: { ...registro(antigo.geografia), estilo: 'marAberto' },
          modulos: {
            ...modulos,
            estatisticas: {
              ...registro(modulos.estatisticas),
              rolagens: Array.from({ length: dados.quantidade * (dados.faces - 1) + 1 }, () => 0),
              historicoPontos: [],
            },
          },
        };
      },
    },
    {
      de: 2,
      para: 3,
      // Partidas salvas antes do esquema 3 são de edições sem sorteio: o primeiro assento começa.
      transformar(antigo) {
        validarEsquema2(antigo);
        const modulos = registro(antigo.modulos);
        return {
          ...antigo,
          versaoEsquema: 3,
          modulos: {
            ...modulos,
            preparacao: { ...registro(modulos.preparacao), sorteio: null },
          },
        };
      },
    },
  ]);
  try {
    validarEsquema3(estado);
    criarContexto(estado as unknown as Estado);
  } catch {
    throw new Error('estadoInvalido');
  }
  return estado as unknown as Estado;
}

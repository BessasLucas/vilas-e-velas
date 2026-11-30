import { estilosMapaV1, resolverEstiloMapa } from '@vivelas/conteudo';
import type { DefinicaoEstiloMapa, DefinicaoMapa, EstiloMapa } from '@vivelas/conteudo';

/** Mistura a semente pública sem consumir os geradores do mapa ou do jogo. */
export function sortearEstilo(semente: number): EstiloMapa {
  const estilos = Object.keys(estilosMapaV1) as EstiloMapa[];
  let h = (semente >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return estilos[((h ^ (h >>> 16)) >>> 0) % estilos.length]!;
}

export function planoDoMapa(formato: DefinicaoMapa, estilo: DefinicaoEstiloMapa): DefinicaoMapa {
  return {
    ...formato,
    ilhas: Math.max(estilo.minIlhas, Math.min(estilo.maxIlhas, formato.ilhas + estilo.ilhas)),
    ilhotas: Math.max(estilo.minIlhotas, formato.ilhotas + estilo.ilhotas),
    desertos: formato.desertos + estilo.desertos,
  };
}

export function resolverEstiloPartida(
  pedido: unknown,
  versaoRegras: number,
  semente: number,
): EstiloMapa {
  const estilo = pedido === undefined ? (versaoRegras === 1 ? 'marAberto' : 'sorteado') : pedido;
  if (estilo === 'sorteado') return sortearEstilo(semente);
  if (typeof estilo !== 'string') throw new Error('estiloDesconhecido');
  return resolverEstiloMapa(estilo).id;
}

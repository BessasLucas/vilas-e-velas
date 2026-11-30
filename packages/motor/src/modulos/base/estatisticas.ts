/**
 * Implementa contadores privados de produção, gasto e descarte no banco.
 * Possui contadores por jogador e escuta pagamento, produção e troca bancária.
 */
import { recursos } from '@vivelas/conteudo';
import type { DefinicoesClassico, Recurso, Recursos } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import { maoVazia, somar } from '../base-consultas.js';
import { criarModuloBase, jsonCopia } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: (ctx) => ({
    jogadores: Object.fromEntries(
      ctx.estado.jogadores.map((j) => [
        j.id,
        { produzido: maoVazia(), gasto: maoVazia(), despejado: maoVazia() },
      ]),
    ),
  }),
  ganchos: {
    aoPagar(ctx, dados) {
      const mao = dados.recursos as Recursos,
        contagem = ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.gasto;
      for (const r of recursos) somar(contagem, r, mao[r] ?? 0);
    },
    aoProduzirRecurso(ctx, dados) {
      somar(
        ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.produzido,
        dados.recurso as Recurso,
        dados.quantidade as number,
      );
    },
    aoTrocarBanco(ctx, dados) {
      somar(
        ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.despejado,
        dados.recurso as Recurso,
        dados.quantidade as number,
      );
    },
  },
  visao(ctx, observador) {
    return observador !== null && ctx.estado.modulos.estatisticas.jogadores[observador]
      ? {
          jogadores: {
            [observador]: jsonCopia(ctx.estado.modulos.estatisticas.jogadores[observador]!),
          },
        }
      : { jogadores: {} };
  },
};

export function criarModuloEstatisticas(definicoes: DefinicoesClassico): Modulo {
  const modulo = criarModuloBase(definicoes, 'estatisticas', dados);
  modulo.definicoes = definicoes.estatisticas;
  modulo.validarDefinicoes = (d) =>
    !!d?.estatisticas &&
    Array.isArray(d.estatisticas.contadores) &&
    ['produzido', 'gasto', 'despejado'].every((c) =>
      d.estatisticas.contadores.includes(c as never),
    );
  return modulo;
}

/**
 * Implementa contadores privados de produção, gasto e descarte no banco.
 * Possui contadores por jogador e escuta pagamento, produção e troca bancária.
 */
import { recursos } from '@vivelas/conteudo';
import type { DefinicoesClassico, Recurso, Recursos } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import { maoVazia, pontuacao, somar } from '../base-consultas.js';
import { criarModuloBase, jsonCopia } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: (ctx) => ({
    rolagens: Array.from(
      { length: ctx.definicoes.base.dados.quantidade * (ctx.definicoes.base.dados.faces - 1) + 1 },
      () => 0,
    ),
    historicoPontos: [],
    jogadores: Object.fromEntries(
      ctx.estado.jogadores.map((j) => [
        j.id,
        { produzido: maoVazia(), gasto: maoVazia(), despejado: maoVazia() },
      ]),
    ),
  }),
  ganchos: {
    aoRolarAntesProducao(ctx, dados) {
      const indice = (dados.soma as number) - ctx.definicoes.base.dados.quantidade;
      ctx.estado.modulos.estatisticas.rolagens[indice]!++;
    },
    antesEncerrarTurno(ctx) {
      ctx.estado.modulos.estatisticas.historicoPontos.push(
        ctx.estado.jogadores.map((j) => pontuacao(ctx, j.id).pontos),
      );
    },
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
    const estatisticas = ctx.estado.modulos.estatisticas;
    return {
      rolagens: [...estatisticas.rolagens],
      historicoPontos: estatisticas.historicoPontos.map((pontos) => [...pontos]),
      jogadores:
        observador !== null && estatisticas.jogadores[observador]
          ? { [observador]: jsonCopia(estatisticas.jogadores[observador]!) }
          : {},
    };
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

/**
 * Implementa Maior Rede, pontos visíveis e encerramento por vitória.
 * Possui o dono da rede e escuta o gancho de pontuação; não dispara outros ganchos.
 */
import type { DefinicoesClassico } from '@vivelas/conteudo';
import type { IdJogador, Json, Modulo } from '../../tipos.js';
import { jogador, pontuacao, tamanhoRede } from '../base-consultas.js';
import { criarModuloBase } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({ donoRede: null }),
  ganchos: {
    pontuar(ctx) {
      const redes = ctx.estado.jogadores.map((j) => ({
        id: j.id,
        tamanho: tamanhoRede(ctx, j.id),
      }));
      const melhor = Math.max(...redes.map((r) => r.tamanho)),
        antigo = ctx.estado.modulos.pontuacao.donoRede;
      let dono: IdJogador | null = null;
      if (melhor >= ctx.definicoes.base.redeMinima) {
        if (antigo !== null && redes.some((r) => r.id === antigo && r.tamanho === melhor))
          dono = antigo;
        else {
          const lideres = redes.filter((r) => r.tamanho === melhor);
          if (lideres.length === 1) dono = lideres[0]!.id;
        }
      }
      if (dono !== antigo) {
        ctx.estado.modulos.pontuacao.donoRede = dono;
        ctx.emitir(
          'tituloRedeAlterado',
          { anterior: antigo, jogador: dono, pontos: ctx.definicoes.base.pontos.rede },
          'todos',
          undefined,
          null,
        );
      }
      if (ctx.estado.fase !== 'preparacao' && ctx.estado.fase !== 'fim') {
        const total = pontuacao(ctx, ctx.estado.atual).pontosTotais;
        if (total >= ctx.definicoes.base.pontos.vitoria) {
          ctx.estado.fase = 'fim';
          ctx.estado.vencedor = ctx.estado.atual;
          ctx.emitir(
            'partidaVencida',
            { jogador: ctx.estado.atual, pontos: total },
            'todos',
            undefined,
            null,
          );
        }
      }
    },
  },
  consultas: {
    visaoJogador(ctx, dados) {
      const id = dados.jogador as number,
        p = pontuacao(ctx, id);
      const visivel: Record<string, Json> = {
        pontos: p.pontos,
        pioneiro: p.pioneiro,
        maiorRede: p.maiorRede,
        ilhasNatais: [...jogador(ctx, id).ilhasNatais],
      };
      if (ctx.estado.fase === 'fim') visivel.pontosFinais = p.pontosTotais;
      else if (dados.observador === id) visivel.pontosTotais = p.pontosTotais;
      return visivel;
    },
  },
  visao: (ctx) => ({ ...ctx.estado.modulos.pontuacao }),
};

export function criarModuloPontuacao(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'pontuacao', dados);
}

/**
 * Implementa rolagem, produção e avanço de turno, possuindo dados e última produção.
 * Dispara os ganchos de rolagem, produção, fim de turno, fim de rodada e pontuação.
 */
import type { DefinicoesClassico } from '@vivelas/conteudo';
import { sortear } from '../../aleatorio.js';
import type { Modulo } from '../../tipos.js';
import { atual, naVez, primeiroJogador, temTecnologia, totalRecursos } from '../base-consultas.js';
import { comando, criarModuloBase, jsonCopia, produzir, semParametros, sempre } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({ dados: null, ultimaProducao: null }),
  comandos: {
    rolar: comando(
      [],
      sempre,
      (ctx, c) => naVez(ctx, c.jogador, 'rolar'),
      (ctx) => {
        const d = ctx.definicoes.base.dados;
        const dados = Array.from(
          { length: d.quantidade },
          () => 1 + Math.floor(sortear(ctx.estado.rng) * d.faces),
        );
        ctx.estado.modulos.producao.dados = dados;
        const soma = dados.reduce((a, b) => a + b, 0);
        ctx.disparar('aoRolarAntesProducao', { dados, soma });
        const c = ctx.estado.modulos.cavalaria,
          j = atual(ctx);
        ctx.emitir('dadosRolados', { jogador: j.id, dados, soma });
        if (soma === d.cavalaria) {
          c.descartes = {};
          for (const p of ctx.estado.jogadores)
            if (totalRecursos(p.recursos) > ctx.definicoes.base.limiteMao)
              c.descartes[p.id] = Math.floor(
                totalRecursos(p.recursos) / ctx.definicoes.base.divisorDescarte,
              );
          c.semRoubo = false;
          ctx.estado.fase = Object.keys(c.descartes).length ? 'descartar' : 'cavalaria';
          ctx.emitir(
            'descartesExigidos',
            { descartes: { ...c.descartes } },
            'todos',
            undefined,
            null,
          );
        } else {
          const ganhos = produzir(
            ctx,
            ctx.geografia.terrenos.filter((t) => t.numero === soma),
          );
          ctx.estado.modulos.producao.ultimaProducao = { turno: ctx.estado.turno, ganhos };
          const indice = ctx.estado.jogadores.findIndex((p) => p.id === j.id);
          if (totalRecursos(ganhos[indice]!) === 0 && temTecnologia(j, 'batedores')) {
            c.escolhasPendentes = ctx.definicoes.base.escolhasBatedores;
            ctx.estado.fase = 'escolher';
            ctx.emitir(
              'escolhaConcedida',
              { jogador: j.id, quantidade: c.escolhasPendentes },
              'todos',
              undefined,
              null,
            );
          } else ctx.estado.fase = 'acoes';
        }
        ctx.disparar('aposProduzir', { dados, soma });
      },
    ),
    encerrarTurno: comando([], sempre, semParametros, (ctx) => {
      ctx.disparar('antesEncerrarTurno');
      const anterior = ctx.estado.atual;
      const indice = ctx.estado.jogadores.findIndex((j) => j.id === anterior);
      ctx.estado.atual = ctx.estado.jogadores[(indice + 1) % ctx.estado.jogadores.length]!.id;
      ctx.estado.turno++;
      ctx.estado.modulos.producao.dados = null;
      ctx.estado.fase = 'rolar';
      ctx.disparar('aoEncerrarTurno', { jogador: anterior });
      // A rodada fecha quando a vez volta a quem começou a partida.
      if (ctx.estado.atual === primeiroJogador(ctx)) ctx.disparar('aoFecharRodada');
      ctx.emitir('turnoEncerrado', { jogador: anterior, proximo: ctx.estado.atual });
      ctx.disparar('pontuar');
    }),
  },
  acoesLegais(ctx, id) {
    return naVez(ctx, id, 'rolar')
      ? [{ tipo: 'rolar' }]
      : naVez(ctx, id)
        ? [{ tipo: 'encerrarTurno' }]
        : [];
  },
  pendencias(ctx) {
    return ['rolar', 'acoes'].includes(ctx.estado.fase)
      ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.fase }]
      : [];
  },
  acaoPadrao(ctx, id) {
    return naVez(ctx, id, 'rolar')
      ? { jogador: id, tipo: 'rolar' }
      : naVez(ctx, id)
        ? { jogador: id, tipo: 'encerrarTurno' }
        : null;
  },
  visao: (ctx) => jsonCopia(ctx.estado.modulos.producao),
};

export function criarModuloProducao(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'producao', dados);
}

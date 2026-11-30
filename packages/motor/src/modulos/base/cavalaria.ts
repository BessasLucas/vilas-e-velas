/**
 * Implementa sete, descartes, movimento da Cavalaria, roubo e escolhas de recurso.
 * Possui a posição, descartes e alvos; não escuta ganchos e não dispara outros módulos.
 */
import { recursos, recursosBasicos } from '@vivelas/conteudo';
import type { DefinicoesClassico, RecursoBasico, Recursos } from '@vivelas/conteudo';
import { sortear } from '../../aleatorio.js';
import type { IdJogador, Modulo } from '../../tipos.js';
import {
  atual,
  escolher,
  jogador,
  maoValida,
  maoVazia,
  naVez,
  podeSerRoubado,
  somar,
  temRecursos,
  totalRecursos,
} from '../base-consultas.js';
import { basico, comando, criarModuloBase, inteiro, roubar } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: (ctx) => ({
    terreno: ctx.geografia.terrenos.find((t) => t.tipo === 'deserto')!.id,
    descartes: {},
    alvosRoubo: [],
    ultimoRoubo: null,
    semRoubo: false,
    escolhasPendentes: 0,
  }),
  comandos: {
    descartar: comando(
      ['recursos'],
      (c) => maoValida(c.recursos),
      (ctx, c) => {
        const deve = ctx.estado.modulos.cavalaria.descartes[c.jogador];
        return (
          ctx.estado.fase === 'descartar' &&
          !!deve &&
          totalRecursos(c.recursos as Recursos) === deve &&
          temRecursos(jogador(ctx, c.jogador), c.recursos as Recursos)
        );
      },
      (ctx, c) => {
        const j = jogador(ctx, c.jogador),
          mao = c.recursos as Recursos,
          quantidade = totalRecursos(mao);
        for (const r of recursos) somar(j.recursos, r, -(mao[r] ?? 0));
        delete ctx.estado.modulos.cavalaria.descartes[j.id];
        ctx.emitir(
          'recursosDescartados',
          { jogador: j.id, recursos: { ...mao }, quantidade },
          [j.id],
          { jogador: j.id, quantidade },
        );
        if (!Object.keys(ctx.estado.modulos.cavalaria.descartes).length)
          ctx.estado.fase = 'cavalaria';
      },
    ),
    moverCavalaria: comando(
      ['terreno'],
      (c) => inteiro(c.terreno),
      (ctx, c) =>
        naVez(ctx, c.jogador, 'cavalaria') &&
        !!ctx.geografia.terrenos[c.terreno as number] &&
        c.terreno !== ctx.estado.modulos.cavalaria.terreno,
      (ctx, c) => {
        const terreno = ctx.geografia.terrenos[c.terreno as number]!,
          cav = ctx.estado.modulos.cavalaria,
          j = atual(ctx);
        cav.terreno = terreno.id;
        ctx.emitir('cavalariaMovida', { jogador: j.id, terreno: terreno.id });
        if (cav.semRoubo) {
          cav.semRoubo = false;
          ctx.estado.fase = 'acoes';
          return;
        }
        const alvos = new Set<IdJogador>();
        for (const v of terreno.vertices) {
          const dono = ctx.estado.construcoes[v]?.dono;
          if (dono !== undefined && dono !== j.id && podeSerRoubado(jogador(ctx, dono)))
            alvos.add(dono);
        }
        cav.alvosRoubo = [...alvos];
        ctx.estado.fase = alvos.size ? 'roubar' : 'acoes';
        if (alvos.size === 1) roubar(ctx, cav.alvosRoubo[0]!);
      },
    ),
    roubar: comando(
      ['vitima'],
      (c) => inteiro(c.vitima),
      (ctx, c) =>
        naVez(ctx, c.jogador, 'roubar') &&
        ctx.estado.modulos.cavalaria.alvosRoubo.includes(c.vitima as number),
      (ctx, c) => roubar(ctx, c.vitima as number),
    ),
    escolherRecurso: comando(
      ['recurso'],
      (c) => basico(c.recurso),
      (ctx, c) => naVez(ctx, c.jogador, 'escolher'),
      (ctx, c) => {
        const j = atual(ctx),
          recurso = c.recurso as RecursoBasico;
        somar(j.recursos, recurso, ctx.definicoes.base.recursosPorEscolha);
        ctx.estado.modulos.cavalaria.escolhasPendentes--;
        ctx.emitir('recursoEscolhido', { jogador: j.id, recurso });
        if (ctx.estado.modulos.cavalaria.escolhasPendentes <= 0) ctx.estado.fase = 'acoes';
      },
    ),
  },
  acoesLegais(ctx, id) {
    const c = ctx.estado.modulos.cavalaria;
    if (ctx.estado.fase === 'descartar' && c.descartes[id])
      return [
        {
          tipo: 'descartar',
          limites: {
            quantidade: c.descartes[id]!,
            maximos: { ...jogador(ctx, id).recursos },
            parametros: ['recursos'],
          },
        },
      ];
    if (naVez(ctx, id, 'cavalaria'))
      return [
        {
          tipo: 'moverCavalaria',
          alvos: {
            terreno: ctx.geografia.terrenos.filter((t) => t.id !== c.terreno).map((t) => t.id),
          },
        },
      ];
    if (naVez(ctx, id, 'roubar')) return [{ tipo: 'roubar', alvos: { vitima: [...c.alvosRoubo] } }];
    if (naVez(ctx, id, 'escolher'))
      return [{ tipo: 'escolherRecurso', alvos: { recurso: [...recursosBasicos] } }];
    return [];
  },
  pendencias(ctx) {
    if (ctx.estado.fase === 'descartar')
      return Object.keys(ctx.estado.modulos.cavalaria.descartes).map((id) => ({
        jogador: Number(id),
        tipo: 'descartar',
      }));
    return ['cavalaria', 'roubar', 'escolher'].includes(ctx.estado.fase)
      ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.fase }]
      : [];
  },
  acaoPadrao(ctx, id) {
    const c = ctx.estado.modulos.cavalaria;
    if (ctx.estado.fase === 'descartar' && c.descartes[id]) {
      const mao = { ...jogador(ctx, id).recursos },
        descarte = maoVazia();
      for (let i = 0; i < c.descartes[id]!; i++) {
        let n = Math.floor(sortear(ctx.estado.rng) * totalRecursos(mao));
        for (const r of recursos) {
          n -= mao[r] ?? 0;
          if (n < 0) {
            somar(mao, r, -1);
            somar(descarte, r, 1);
            break;
          }
        }
      }
      return { jogador: id, tipo: 'descartar', recursos: descarte };
    }
    if (naVez(ctx, id, 'cavalaria'))
      return {
        jogador: id,
        tipo: 'moverCavalaria',
        terreno: escolher(
          ctx,
          ctx.geografia.terrenos.filter((t) => t.id !== c.terreno),
        )!.id,
      };
    if (naVez(ctx, id, 'roubar'))
      return { jogador: id, tipo: 'roubar', vitima: escolher(ctx, c.alvosRoubo)! };
    if (naVez(ctx, id, 'escolher'))
      return { jogador: id, tipo: 'escolherRecurso', recurso: escolher(ctx, recursosBasicos)! };
    return null;
  },
  visao(ctx, observador) {
    const c = ctx.estado.modulos.cavalaria,
      roubo = c.ultimoRoubo;
    return {
      terreno: c.terreno,
      descartes: { ...c.descartes },
      semRoubo: c.semRoubo,
      escolhasPendentes: c.escolhasPendentes,
      alvosRoubo: observador === ctx.estado.atual ? [...c.alvosRoubo] : [],
      ultimoRoubo:
        roubo && (roubo.de === observador || roubo.para === observador) ? { ...roubo } : null,
    };
  },
};

export function criarModuloCavalaria(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'cavalaria', dados);
}

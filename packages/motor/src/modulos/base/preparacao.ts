/**
 * Implementa a fundação inicial em ordem de cobra e possui a fatia de etapa e posição.
 * Escuta o primeiro comando; dispara pontuação ao colocar casas e ligações.
 */
import { recursoPorTerreno } from '@vivelas/conteudo';
import type { DefinicoesClassico, PecaLigacao } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import {
  arestasIniciais,
  atual,
  escolher,
  maoVazia,
  naVez,
  ordemPreparacao,
  somar,
  verticesIniciais,
} from '../base-consultas.js';
import { acaoVertice, comando, criarModuloBase, jsonCopia, pecaValida, texto } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({ etapa: 'casa', indice: 0, ultimaCasa: null }),
  ganchos: {
    aoPrimeiroComando(ctx) {
      ctx.emitir(
        'preparacaoIniciada',
        { casas: ctx.definicoes.base.preparacao.casas, ordem: ordemPreparacao(ctx) },
        'todos',
        undefined,
        null,
      );
    },
  },
  comandos: {
    colocarCasaInicial: comando(
      ['vertice'],
      (c) => texto(c.vertice),
      (ctx, c) =>
        naVez(ctx, c.jogador, 'preparacao') &&
        ctx.estado.modulos.preparacao.etapa === 'casa' &&
        verticesIniciais(ctx).some((v) => v.id === c.vertice),
      (ctx, c) => {
        const id = c.vertice as string,
          v = ctx.geografia.vertices[id]!,
          j = atual(ctx),
          p = ctx.estado.modulos.preparacao;
        ctx.estado.construcoes[id] = { dono: j.id, nivel: 1 };
        p.ultimaCasa = id;
        p.etapa = 'ligacao';
        const ilha = ctx.geografia.terrenos[v.terrenos[0]!]!.ilha;
        if (!j.ilhasNatais.includes(ilha)) j.ilhasNatais.push(ilha);
        const ganhos = maoVazia();
        if (p.indice >= ctx.estado.jogadores.length)
          for (const tid of v.terrenos) {
            const recurso = recursoPorTerreno[ctx.geografia.terrenos[tid]!.tipo];
            if (recurso !== null) {
              somar(j.recursos, recurso, ctx.definicoes.base.preparacao.recursosPorTerreno);
              somar(ganhos, recurso, ctx.definicoes.base.preparacao.recursosPorTerreno);
            }
          }
        ctx.emitir('casaFundada', { jogador: j.id, vertice: id, preparacao: true, ganhos });
        ctx.disparar('pontuar');
      },
    ),
    colocarLigacaoInicial: comando(
      ['aresta', 'peca'],
      (c) => texto(c.aresta) && pecaValida(c.peca),
      (ctx, c) =>
        naVez(ctx, c.jogador, 'preparacao') &&
        ctx.estado.modulos.preparacao.etapa === 'ligacao' &&
        arestasIniciais(ctx, c.peca as PecaLigacao).some((a) => a.id === c.aresta),
      (ctx, c) => {
        const p = ctx.estado.modulos.preparacao,
          ordem = ordemPreparacao(ctx);
        ctx.estado.ligacoes[c.aresta as string] = {
          dono: c.jogador,
          peca: c.peca as PecaLigacao,
        };
        ctx.emitir('ligacaoConstruida', {
          jogador: c.jogador,
          aresta: c.aresta as string,
          peca: c.peca as PecaLigacao,
          preparacao: true,
        });
        p.indice++;
        if (p.indice >= ordem.length) {
          ctx.estado.fase = 'rolar';
          ctx.estado.atual = ctx.estado.jogadores[0]!.id;
          ctx.estado.turno = 1;
          p.ultimaCasa = null;
          ctx.emitir('partidaIniciada', { jogador: ctx.estado.atual }, 'todos', undefined, null);
        } else {
          ctx.estado.atual = ordem[p.indice]!;
          p.etapa = 'casa';
        }
        ctx.disparar('pontuar');
      },
    ),
  },
  acoesLegais(ctx, id) {
    if (!naVez(ctx, id, 'preparacao')) return [];
    if (ctx.estado.modulos.preparacao.etapa === 'casa')
      return acaoVertice('colocarCasaInicial', verticesIniciais(ctx), null, ctx, id);
    return (['rota', 'barco'] as const).flatMap((peca) => {
      const arestas = arestasIniciais(ctx, peca);
      return arestas.length
        ? [
            {
              tipo: 'colocarLigacaoInicial',
              alvos: { aresta: arestas.map((a) => a.id), peca: [peca] },
            },
          ]
        : [];
    });
  },
  pendencias(ctx) {
    return ctx.estado.fase === 'preparacao'
      ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.modulos.preparacao.etapa }]
      : [];
  },
  acaoPadrao(ctx, id) {
    if (!naVez(ctx, id, 'preparacao')) return null;
    if (ctx.estado.modulos.preparacao.etapa === 'casa') {
      const v = escolher(ctx, verticesIniciais(ctx));
      return v ? { tipo: 'colocarCasaInicial', jogador: id, vertice: v.id } : null;
    }
    const opcoes = (['rota', 'barco'] as const).flatMap((peca) =>
      arestasIniciais(ctx, peca).map((a) => ({ peca, aresta: a.id })),
    );
    const alvo = escolher(ctx, opcoes);
    return alvo ? { tipo: 'colocarLigacaoInicial', jogador: id, ...alvo } : null;
  },
  visao: (ctx) => ({ ...jsonCopia(ctx.estado.modulos.preparacao), ordem: ordemPreparacao(ctx) }),
};

export function criarModuloPreparacao(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'preparacao', dados);
}

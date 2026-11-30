/**
 * Implementa Casas, Cabeçotes, Rotas, Barcos e movimento marítimo.
 * Possui os controles de Barco e ligações grátis; escuta fim de turno e dispara pontuação.
 */
import type { DefinicoesClassico, PecaLigacao } from '@vivelas/conteudo';
import type { AcaoLegal, Modulo } from '../../tipos.js';
import {
  acaoComCusto,
  arestasParaLigacao,
  atual,
  casasParaEvoluir,
  custoLigacao,
  destinosDoBarco,
  ilhasOcupadas,
  jogador,
  naVez,
  pagar,
  verticesParaCasa,
} from '../base-consultas.js';
import { acaoVertice, comando, criarModuloBase, custoPago, pecaValida, texto } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({ barcoMovido: false, ligacoesGratis: 0 }),
  ganchos: {
    aoEncerrarTurno(ctx) {
      ctx.estado.modulos.construcao.barcoMovido = false;
      ctx.estado.modulos.construcao.ligacoesGratis = 0;
    },
  },
  comandos: {
    construirLigacao: comando(
      ['aresta', 'peca'],
      (c) => texto(c.aresta) && pecaValida(c.peca),
      (ctx, c) =>
        custoPago(ctx, c, custoLigacao(ctx, jogador(ctx, c.jogador), c.peca as PecaLigacao)) &&
        arestasParaLigacao(ctx, c.jogador, c.peca as PecaLigacao).some((a) => a.id === c.aresta),
      (ctx, c) => {
        const j = atual(ctx),
          custo = custoLigacao(ctx, j, c.peca as PecaLigacao),
          gratis = ctx.estado.modulos.construcao.ligacoesGratis > 0;
        if (gratis) ctx.estado.modulos.construcao.ligacoesGratis--;
        const ouro = pagar(ctx, j, custo);
        ctx.estado.ligacoes[c.aresta as string] = {
          dono: j.id,
          peca: c.peca as PecaLigacao,
          turno: ctx.estado.turno,
        };
        ctx.emitir('ligacaoConstruida', {
          jogador: j.id,
          aresta: c.aresta as string,
          peca: c.peca as PecaLigacao,
          preparacao: false,
          gratis,
          ouro,
        });
        ctx.disparar('pontuar');
      },
    ),
    moverBarco: comando(
      ['origem', 'destino'],
      (c) => texto(c.origem) && texto(c.destino),
      (ctx, c) =>
        naVez(ctx, c.jogador) &&
        !ctx.estado.modulos.construcao.barcoMovido &&
        ctx.estado.ligacoes[c.origem as string]?.dono === c.jogador &&
        destinosDoBarco(ctx, c.origem as string).some((a) => a.id === c.destino),
      (ctx, c) => {
        const origem = ctx.estado.ligacoes[c.origem as string]!;
        if (origem.turno === undefined) delete ctx.estado.ligacoes[c.origem as string];
        else {
          origem.dono = null;
          origem.peca = null;
        }
        ctx.estado.ligacoes[c.destino as string] = {
          dono: c.jogador,
          peca: 'barco',
          turno: ctx.estado.turno,
        };
        ctx.estado.modulos.construcao.barcoMovido = true;
        ctx.emitir('barcoMovido', {
          jogador: c.jogador,
          origem: c.origem as string,
          destino: c.destino as string,
        });
        ctx.disparar('pontuar');
      },
    ),
    construirCasa: comando(
      ['vertice'],
      (c) => texto(c.vertice),
      (ctx, c) =>
        custoPago(ctx, c, ctx.definicoes.base.custos.casa) &&
        verticesParaCasa(ctx, c.jogador).some((v) => v.id === c.vertice),
      (ctx, c) => {
        const j = atual(ctx),
          id = c.vertice as string,
          v = ctx.geografia.vertices[id]!;
        const ouro = pagar(ctx, j, ctx.definicoes.base.custos.casa);
        const ilha = ctx.geografia.terrenos[v.terrenos[0]!]!.ilha;
        const pioneiro = !ilhasOcupadas(ctx, j.id).includes(ilha) && !j.ilhasNatais.includes(ilha);
        ctx.estado.construcoes[id] = { dono: j.id, nivel: 1 };
        ctx.emitir('casaFundada', {
          jogador: j.id,
          vertice: id,
          preparacao: false,
          ouro,
          pioneiro,
          ilha,
        });
        ctx.disparar('pontuar');
      },
    ),
    evoluir: comando(
      ['vertice'],
      (c) => texto(c.vertice),
      (ctx, c) =>
        custoPago(ctx, c, ctx.definicoes.base.custos.cabecote) &&
        casasParaEvoluir(ctx, c.jogador).some((v) => v.id === c.vertice),
      (ctx, c) => {
        const ouro = pagar(ctx, atual(ctx), ctx.definicoes.base.custos.cabecote);
        ctx.estado.construcoes[c.vertice as string]!.nivel = 2;
        ctx.emitir('cabecoteErguido', { jogador: c.jogador, vertice: c.vertice as string, ouro });
        ctx.disparar('pontuar');
      },
    ),
  },
  acoesLegais(ctx, id) {
    if (!naVez(ctx, id)) return [];
    const j = jogador(ctx, id),
      acoes: AcaoLegal[] = [];
    for (const peca of ['rota', 'barco'] as const) {
      const arestas = arestasParaLigacao(ctx, id, peca);
      if (arestas.length)
        acoes.push(
          acaoComCusto(
            'construirLigacao',
            { aresta: arestas.map((a) => a.id), peca: [peca] },
            custoLigacao(ctx, j, peca),
            ctx,
            j,
          ),
        );
    }
    acoes.push(
      ...acaoVertice(
        'construirCasa',
        verticesParaCasa(ctx, id),
        ctx.definicoes.base.custos.casa,
        ctx,
        id,
      ),
    );
    acoes.push(
      ...acaoVertice(
        'evoluir',
        casasParaEvoluir(ctx, id),
        ctx.definicoes.base.custos.cabecote,
        ctx,
        id,
      ),
    );
    if (!ctx.estado.modulos.construcao.barcoMovido)
      for (const a of Object.values(ctx.geografia.arestas))
        if (ctx.estado.ligacoes[a.id]?.dono === id) {
          const destinos = destinosDoBarco(ctx, a.id);
          if (destinos.length)
            acoes.push({
              tipo: 'moverBarco',
              alvos: { origem: [a.id], destino: destinos.map((d) => d.id) },
            });
        }
    return acoes;
  },
  visao: (ctx) => ({ ...ctx.estado.modulos.construcao }),
};

export function criarModuloConstrucao(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'construcao', dados);
}

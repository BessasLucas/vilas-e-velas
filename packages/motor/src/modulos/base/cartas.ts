/**
 * Implementa o baralho privado, compra e resolução das seis cartas.
 * Possui baralho e uso no turno; escuta fim de turno e dispara pontuação.
 */
import type { DefinicoesClassico, TipoCarta } from '@vivelas/conteudo';
import { embaralhar } from '../../aleatorio.js';
import type { AcaoLegal, Modulo } from '../../tipos.js';
import {
  acaoComCusto,
  atual,
  cartaJogavel,
  escolher,
  jogador,
  naVez,
  pagar,
  podeSerRoubado,
  somar,
  tirarRecurso,
} from '../base-consultas.js';
import {
  comando,
  criarModuloBase,
  custoPago,
  inteiro,
  jsonCopia,
  produzir,
  sempre,
} from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial(ctx) {
    const baralho: TipoCarta[] = [];
    for (const [tipo, carta] of Object.entries(ctx.definicoes.base.cartas))
      for (let i = 0; i < carta.quantidade; i++) baralho.push(tipo as TipoCarta);
    embaralhar(baralho, ctx.estado.rng);
    return { baralho, cartaJogada: false };
  },
  ganchos: {
    aoEncerrarTurno(ctx) {
      ctx.estado.modulos.cartas.cartaJogada = false;
    },
  },
  comandos: {
    comprarCarta: comando(
      [],
      sempre,
      (ctx, c) =>
        custoPago(ctx, c, ctx.definicoes.base.custos.carta) &&
        ctx.estado.modulos.cartas.baralho.length > 0,
      (ctx, c) => {
        const j = atual(ctx),
          ouro = pagar(ctx, j, ctx.definicoes.base.custos.carta),
          tipo = ctx.estado.modulos.cartas.baralho.pop()!;
        j.cartas.push({ tipo, turno: ctx.estado.turno });
        ctx.emitir('cartaComprada', { jogador: j.id, carta: tipo, ouro }, [c.jogador], {
          jogador: j.id,
          ouro,
        });
        ctx.disparar('pontuar');
      },
    ),
    jogarCarta: comando(
      ['carta'],
      (c) => inteiro(c.carta),
      (ctx, c) => naVez(ctx, c.jogador) && cartaJogavel(ctx, c.carta as number),
      (ctx, c) => {
        const j = atual(ctx),
          carta = j.cartas.splice(c.carta as number, 1)[0]!;
        ctx.estado.modulos.cartas.cartaJogada = true;
        ctx.emitir('cartaJogada', { jogador: j.id, carta: carta.tipo });
        switch (carta.tipo) {
          case 'safraExtra':
            ctx.estado.fase = 'safra';
            break;
          case 'ventoForte':
            ctx.estado.modulos.cavalaria.semRoubo = true;
            ctx.estado.fase = 'cavalaria';
            break;
          case 'pedagio': {
            const alvos: number[] = [];
            for (const rival of ctx.estado.jogadores)
              if (rival.id !== j.id && podeSerRoubado(rival)) {
                for (let i = 0; i < ctx.definicoes.base.pedagioPorRival; i++) {
                  const recurso = tirarRecurso(ctx, rival);
                  if (recurso === null) break;
                  somar(j.recursos, recurso, 1);
                  ctx.emitir(
                    'pedagioCobrado',
                    { de: rival.id, para: j.id, recurso },
                    [rival.id, j.id],
                    { de: rival.id, para: j.id },
                  );
                }
                alvos.push(rival.id);
              }
            ctx.emitir('pedagioConcluido', { jogador: j.id, alvos });
            break;
          }
          case 'pepita':
            somar(j.recursos, 'ouro', ctx.definicoes.base.pepita);
            ctx.emitir('ouroRecebido', {
              jogador: j.id,
              quantidade: ctx.definicoes.base.pepita,
              origem: 'pepita',
            });
            break;
          case 'mutirao':
            ctx.estado.modulos.construcao.ligacoesGratis = ctx.definicoes.base.mutirao;
            ctx.emitir('ligacoesConcedidas', {
              jogador: j.id,
              quantidade: ctx.definicoes.base.mutirao,
            });
            break;
        }
      },
    ),
    ativarTerreno: comando(
      ['terreno'],
      (c) => inteiro(c.terreno),
      (ctx, c) =>
        naVez(ctx, c.jogador, 'safra') &&
        !!ctx.geografia.terrenos[c.terreno as number] &&
        ctx.geografia.terrenos[c.terreno as number]!.tipo !== 'deserto',
      (ctx, c) => {
        const terreno = ctx.geografia.terrenos[c.terreno as number]!;
        const ganhos = produzir(ctx, [terreno]);
        ctx.emitir('safraRealizada', { jogador: c.jogador, terreno: terreno.id, ganhos });
        ctx.estado.fase = 'acoes';
      },
    ),
  },
  acoesLegais(ctx, id) {
    if (naVez(ctx, id, 'safra'))
      return [
        {
          tipo: 'ativarTerreno',
          alvos: {
            terreno: ctx.geografia.terrenos.filter((t) => t.tipo !== 'deserto').map((t) => t.id),
          },
        },
      ];
    if (!naVez(ctx, id)) return [];
    const j = jogador(ctx, id),
      acoes: AcaoLegal[] = [];
    if (ctx.estado.modulos.cartas.baralho.length)
      acoes.push(acaoComCusto('comprarCarta', {}, ctx.definicoes.base.custos.carta, ctx, j));
    const jogaveis = j.cartas.flatMap((_, i) => (cartaJogavel(ctx, i) ? [i] : []));
    if (jogaveis.length) acoes.push({ tipo: 'jogarCarta', alvos: { carta: jogaveis } });
    return acoes;
  },
  pendencias: (ctx) =>
    ctx.estado.fase === 'safra' ? [{ jogador: ctx.estado.atual, tipo: 'safra' }] : [],
  acaoPadrao(ctx, id) {
    return naVez(ctx, id, 'safra')
      ? {
          jogador: id,
          tipo: 'ativarTerreno',
          terreno: escolher(
            ctx,
            ctx.geografia.terrenos.filter((t) => t.tipo !== 'deserto'),
          )!.id,
        }
      : null;
  },
  visao: (ctx) => ({
    baralhoRestante: ctx.estado.modulos.cartas.baralho.length,
    cartaJogada: ctx.estado.modulos.cartas.cartaJogada,
  }),
  consultas: {
    visaoJogador(ctx, dados) {
      const j = jogador(ctx, dados.jogador as number);
      return dados.observador === j.id
        ? { cartas: jsonCopia(j.cartas), totalCartas: j.cartas.length }
        : { totalCartas: j.cartas.length };
    },
  },
};

export function criarModuloCartas(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'cartas', dados);
}

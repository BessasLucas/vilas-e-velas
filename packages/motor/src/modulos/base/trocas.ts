/**
 * Implementa propostas, respostas, fechamento e cancelamento de trocas entre jogadores.
 * Possui fatia vazia e opera a proposta de comércio; não escuta nem dispara ganchos.
 */
import { recursos } from '@vivelas/conteudo';
import type { DefinicoesClassico, Recursos } from '@vivelas/conteudo';
import type { AcaoLegal, Modulo } from '../../tipos.js';
import {
  atual,
  jogador,
  maoValida,
  naVez,
  somar,
  temRecursos,
  totalRecursos,
} from '../base-consultas.js';
import { comando, criarModuloBase, inteiro, sempre } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  requer: ['comercio'],
  estadoInicial: () => ({}),
  comandos: {
    proporTroca: comando(
      ['oferta', 'pedido'],
      (c) => maoValida(c.oferta) && maoValida(c.pedido),
      (ctx, c) => {
        const oferta = c.oferta as Recursos,
          pedido = c.pedido as Recursos;
        return (
          naVez(ctx, c.jogador) &&
          totalRecursos(oferta) >= ctx.definicoes.base.minimoTroca &&
          totalRecursos(pedido) >= ctx.definicoes.base.minimoTroca &&
          recursos.every(
            (r) =>
              !(oferta[r] && pedido[r]) &&
              (pedido[r] ?? 0) <= ctx.definicoes.base.limitePedidoTroca,
          ) &&
          temRecursos(jogador(ctx, c.jogador), oferta)
        );
      },
      (ctx, c) => {
        const limpar = (mao: Recursos): Recursos =>
          Object.fromEntries(
            recursos.filter((r) => (mao[r] ?? 0) > 0).map((r) => [r, mao[r]!]),
          ) as Recursos;
        const oferta = limpar(c.oferta as Recursos),
          pedido = limpar(c.pedido as Recursos);
        ctx.estado.modulos.comercio.proposta = {
          de: c.jogador,
          oferta,
          pedido,
          respostas: Object.fromEntries(ctx.estado.jogadores.map((j) => [j.id, null])),
        };
        ctx.estado.modulos.comercio.propostasNoTurno++;
        ctx.estado.fase = 'troca';
        ctx.emitir('trocaProposta', {
          jogador: c.jogador,
          oferta: { ...oferta },
          pedido: { ...pedido },
        });
      },
    ),
    responderTroca: comando(
      ['aceita'],
      (c) => typeof c.aceita === 'boolean',
      (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta;
        return (
          ctx.estado.fase === 'troca' &&
          !!p &&
          p.de !== c.jogador &&
          (!c.aceita || temRecursos(jogador(ctx, c.jogador), p.pedido))
        );
      },
      (ctx, c) => {
        ctx.estado.modulos.comercio.proposta!.respostas[c.jogador] = c.aceita as boolean;
        ctx.emitir('trocaRespondida', { jogador: c.jogador, aceita: c.aceita as boolean });
      },
    ),
    fecharTroca: comando(
      ['parceiro'],
      (c) => inteiro(c.parceiro),
      (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta,
          rival = ctx.estado.jogadores.find((j) => j.id === c.parceiro);
        return (
          naVez(ctx, c.jogador, 'troca') &&
          !!p &&
          !!rival &&
          p.respostas[rival.id] === true &&
          temRecursos(jogador(ctx, p.de), p.oferta) &&
          temRecursos(rival, p.pedido)
        );
      },
      (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta!,
          j = atual(ctx),
          rival = jogador(ctx, c.parceiro as number);
        for (const r of recursos) {
          const diferenca = (p.pedido[r] ?? 0) - (p.oferta[r] ?? 0);
          somar(j.recursos, r, diferenca);
          somar(rival.recursos, r, -diferenca);
        }
        ctx.emitir('trocaConcluida', {
          jogador: j.id,
          parceiro: rival.id,
          oferta: { ...p.oferta },
          pedido: { ...p.pedido },
        });
        ctx.estado.modulos.comercio.proposta = null;
        ctx.estado.fase = 'acoes';
      },
    ),
    cancelarTroca: comando(
      [],
      sempre,
      (ctx, c) => naVez(ctx, c.jogador, 'troca'),
      (ctx, c) => {
        ctx.estado.modulos.comercio.proposta = null;
        ctx.estado.fase = 'acoes';
        ctx.emitir('trocaCancelada', { jogador: c.jogador });
      },
    ),
  },
  acoesLegais(ctx, id) {
    const j = jogador(ctx, id),
      p = ctx.estado.modulos.comercio.proposta;
    if (naVez(ctx, id))
      return totalRecursos(j.recursos)
        ? [
            {
              tipo: 'proporTroca',
              limites: {
                ofertaMaxima: { ...j.recursos },
                pedidoMaximo: ctx.definicoes.base.limitePedidoTroca,
                recursos: [...recursos],
                minimoPorMao: ctx.definicoes.base.minimoTroca,
                semSobreposicao: true,
                parametros: ['oferta', 'pedido'],
              },
            },
          ]
        : [];
    if (ctx.estado.fase !== 'troca' || !p) return [];
    if (p.de !== id)
      return [
        {
          tipo: 'responderTroca',
          alvos: { aceita: temRecursos(j, p.pedido) ? [false, true] : [false] },
        },
      ];
    const acoes: AcaoLegal[] = [{ tipo: 'cancelarTroca' }];
    const parceiros = ctx.estado.jogadores
      .filter(
        (r) => p.respostas[r.id] === true && temRecursos(r, p.pedido) && temRecursos(j, p.oferta),
      )
      .map((r) => r.id);
    if (parceiros.length) acoes.push({ tipo: 'fecharTroca', alvos: { parceiro: parceiros } });
    return acoes;
  },
  pendencias(ctx) {
    const p = ctx.estado.modulos.comercio.proposta;
    if (ctx.estado.fase !== 'troca' || !p) return [];
    return [
      { jogador: p.de, tipo: 'troca' },
      ...ctx.estado.jogadores
        .filter((j) => j.id !== p.de && p.respostas[j.id] === null)
        .map((j) => ({ jogador: j.id, tipo: 'responderTroca' })),
    ];
  },
  acaoPadrao(ctx, id) {
    const p = ctx.estado.modulos.comercio.proposta;
    if (ctx.estado.fase !== 'troca' || !p) return null;
    return id === p.de
      ? { jogador: id, tipo: 'cancelarTroca' }
      : p.respostas[id] === null
        ? { jogador: id, tipo: 'responderTroca', aceita: false }
        : null;
  },
  visao: () => ({}),
};

export function criarModuloTrocas(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'trocas', dados);
}

/**
 * Implementa a pesquisa das tecnologias definidas no conteúdo.
 * Possui fatia vazia; não escuta ganchos e dispara pontuação após cada pesquisa.
 */
import type { DefinicoesClassico, Tecnologia } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import { acaoComCusto, atual, jogador, naVez, pagar, temTecnologia } from '../base-consultas.js';
import { comando, criarModuloBase, custoPago, texto } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({}),
  comandos: {
    pesquisar: comando(
      ['tecnologia'],
      (c) => texto(c.tecnologia),
      (ctx, c) => {
        const tec = c.tecnologia as Tecnologia,
          definicao = Object.hasOwn(ctx.definicoes.base.tecnologias, tec)
            ? ctx.definicoes.base.tecnologias[tec]
            : null;
        return (
          !!definicao &&
          custoPago(ctx, c, definicao.custo) &&
          !temTecnologia(jogador(ctx, c.jogador), tec)
        );
      },
      (ctx, c) => {
        const tec = c.tecnologia as Tecnologia,
          j = atual(ctx),
          ouro = pagar(ctx, j, ctx.definicoes.base.tecnologias[tec].custo);
        j.tecnologias.push(tec);
        ctx.emitir('tecnologiaPesquisada', { jogador: j.id, tecnologia: tec, ouro });
        ctx.disparar('pontuar');
      },
    ),
  },
  acoesLegais(ctx, id) {
    if (!naVez(ctx, id)) return [];
    const j = jogador(ctx, id);
    return (Object.keys(ctx.definicoes.base.tecnologias) as Tecnologia[])
      .filter((tec) => !temTecnologia(j, tec))
      .map((tecnologia) =>
        acaoComCusto(
          'pesquisar',
          { tecnologia: [tecnologia] },
          ctx.definicoes.base.tecnologias[tecnologia].custo,
          ctx,
          j,
        ),
      );
  },
  consultas: {
    visaoJogador(ctx, dados) {
      return { tecnologias: [...jogador(ctx, dados.jogador as number).tecnologias] };
    },
  },
  visao: () => ({}),
};

export function criarModuloTecnologias(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'tecnologias', dados);
}

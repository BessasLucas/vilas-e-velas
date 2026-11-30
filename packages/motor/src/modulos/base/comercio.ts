/**
 * Implementa trocas com banco e os serviços públicos de pagamento.
 * Possui a proposta e seu contador; escuta criação e fim de turno e dispara troca bancária.
 */
import { recursosBasicos } from '@vivelas/conteudo';
import type { DefinicoesClassico, Recurso, RecursoBasico, Recursos } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import {
  atual,
  jogador,
  maoVazia,
  naVez,
  pagar,
  podePagar,
  somar,
  taxaBanco,
  totalRecursos,
} from '../base-consultas.js';
import { basico, comando, criarModuloBase, jsonCopia } from './comum.js';

const dados: Parameters<typeof criarModuloBase>[2] = {
  estadoInicial: () => ({ proposta: null, propostasNoTurno: 0 }),
  ganchos: {
    aoCriar(ctx) {
      for (const j of ctx.estado.jogadores) j.recursos = maoVazia();
    },
    aoEncerrarTurno(ctx) {
      ctx.estado.modulos.comercio.propostasNoTurno = 0;
    },
    pagarCusto(ctx, dados) {
      dados.ouro = pagar(ctx, jogador(ctx, dados.jogador as number), dados.custo as Recursos);
    },
  },
  consultas: {
    podePagar(ctx, dados) {
      return podePagar(ctx, jogador(ctx, dados.jogador as number), dados.custo as Recursos);
    },
    visaoJogador(ctx, dados) {
      const j = jogador(ctx, dados.jogador as number);
      return dados.observador === j.id
        ? { recursos: { ...j.recursos }, totalRecursos: totalRecursos(j.recursos) }
        : { totalRecursos: totalRecursos(j.recursos) };
    },
  },
  comandos: {
    trocarBanco: comando(
      ['dar', 'receber'],
      (c) => basico(c.dar) && basico(c.receber),
      (ctx, c) =>
        naVez(ctx, c.jogador) &&
        c.dar !== c.receber &&
        (jogador(ctx, c.jogador).recursos[c.dar as Recurso] ?? 0) >=
          taxaBanco(ctx, jogador(ctx, c.jogador), c.dar as Recurso),
      (ctx, c) => {
        const j = atual(ctx),
          dar = c.dar as RecursoBasico,
          receber = c.receber as RecursoBasico,
          taxa = taxaBanco(ctx, j, dar);
        somar(j.recursos, dar, -taxa);
        somar(j.recursos, receber, ctx.definicoes.base.recebidosBanco);
        ctx.disparar('aoTrocarBanco', { jogador: j.id, recurso: dar, quantidade: taxa });
        ctx.emitir('trocaBancoRealizada', { jogador: j.id, dar, receber, taxa });
      },
    ),
  },
  acoesLegais(ctx, id) {
    if (!naVez(ctx, id)) return [];
    const j = jogador(ctx, id);
    return recursosBasicos.map((dar) => ({
      tipo: 'trocarBanco',
      alvos: { dar: [dar], receber: recursosBasicos.filter((r) => r !== dar) },
      custo: { [dar]: taxaBanco(ctx, j, dar) },
      pagavel: (j.recursos[dar] ?? 0) >= taxaBanco(ctx, j, dar),
      limites: { taxa: taxaBanco(ctx, j, dar) },
    }));
  },
  visao: (ctx) => jsonCopia(ctx.estado.modulos.comercio),
};

export function criarModuloComercio(definicoes: DefinicoesClassico): Modulo {
  return criarModuloBase(definicoes, 'comercio', dados);
}

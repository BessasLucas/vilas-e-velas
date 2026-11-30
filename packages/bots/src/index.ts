import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';

/** O sorteio pertence ao chamador; o bot nunca acessa a semente da partida. */
export type Sorteio = () => number;
export type Decidir = (visao: Visao, acoes: AcaoLegal[], sorteio: Sorteio) => Comando;
export interface Bot {
  decidir: Decidir;
}

export {
  criarBot,
  CONFIGURACAO_PADRAO,
  ORCAMENTO_SERVIDOR,
  ORCAMENTO_LOCAL,
} from './estrategia/index.js';
export type {
  ConfiguracaoEstrategia,
  OpcoesBot,
  NivelBot,
  OrcamentoSimulacao,
} from './estrategia/index.js';

/** Bot de último recurso: resolve a pendência pelo motor e encerra sua fase de ações. */
export const botMinimo: Bot = {
  decidir(visao, acoes, sorteio) {
    void sorteio;
    const jogador = visao.jogadores.find((j) => Object.hasOwn(j, 'recursos'));
    if (typeof jogador?.id !== 'number' || !acoes.some((a) => a.pagavel !== false && !a.motivo)) {
      throw new Error('botSemPendencia');
    }
    const encerrar =
      visao.fase === 'acoes' &&
      acoes.some((a) => a.tipo === 'encerrarTurno' && a.pagavel !== false && !a.motivo);
    return { jogador: jogador.id, tipo: encerrar ? 'encerrarTurno' : 'padrao' };
  },
};

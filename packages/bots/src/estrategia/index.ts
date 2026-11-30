import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';

import { decidir } from './estrategia.js';
import { resolverConfiguracao } from './configuracao.js';
import type { OpcoesBot } from './configuracao.js';

export { CONFIGURACAO_PADRAO } from './configuracao.js';
export type { ConfiguracaoEstrategia, OpcoesBot } from './configuracao.js';

export interface Bot {
  decidir(visao: Visao, acoes: AcaoLegal[], sorteio: () => number): Comando;
}

export function criarBot(_opcoes: OpcoesBot = {}): Bot {
  const configuracao = resolverConfiguracao(_opcoes);
  return {
    decidir(visao, acoes, sorteio) {
      return decidir(visao, acoes, sorteio, configuracao);
    },
  };
}

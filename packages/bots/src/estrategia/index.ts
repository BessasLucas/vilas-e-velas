import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';

import { decidir } from './estrategia.js';
import { decidirFacil } from './facil.js';
import { decidirDificil } from './dificil.js';
import { resolverConfiguracao, resolverOrcamento } from './configuracao.js';
import type { OpcoesBot } from './configuracao.js';

export { CONFIGURACAO_PADRAO, ORCAMENTO_SERVIDOR, ORCAMENTO_LOCAL } from './configuracao.js';
export type {
  ConfiguracaoEstrategia,
  OpcoesBot,
  NivelBot,
  OrcamentoSimulacao,
} from './configuracao.js';

export interface Bot {
  decidir(visao: Visao, acoes: AcaoLegal[], sorteio: () => number): Comando;
}

export function criarBot(_opcoes: OpcoesBot = {}): Bot {
  const configuracao = resolverConfiguracao(_opcoes);
  const nivel = _opcoes.nivel ?? 'normal';
  const orcamento = resolverOrcamento(_opcoes.simulacao);
  return {
    decidir(visao, acoes, sorteio) {
      if (nivel === 'facil' && sorteio() < 1 / 3) return decidirFacil(visao, acoes, sorteio);
      if (nivel === 'dificil')
        return decidirDificil(visao, acoes, sorteio, configuracao, orcamento);
      return decidir(visao, acoes, sorteio, configuracao);
    },
  };
}

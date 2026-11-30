import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';
import { idDoObservador } from './estrategia.js';

function escolher<T>(itens: readonly T[], sorteio: () => number): T {
  return itens[Math.min(itens.length - 1, Math.floor(sorteio() * itens.length))]!;
}

/** Sorteia ação e alvos apenas do catálogo autorizado, inclusive fora da vez. */
export function decidirFacil(visao: Visao, acoes: AcaoLegal[], sorteio: () => number): Comando {
  const jogador = idDoObservador(visao);
  const disponiveis = acoes.filter(
    (acao) => acao.pagavel !== false && !acao.motivo && acao.tipo !== 'padrao',
  );
  if (!disponiveis.length) {
    if (acoes.some((acao) => acao.tipo === 'padrao')) return { jogador, tipo: 'padrao' };
    throw new Error('semAcaoLegal');
  }
  const acao = escolher(disponiveis, sorteio);
  const comando: Comando = { jogador, tipo: acao.tipo };
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {}))
    comando[parametro] = escolher(valores, sorteio);
  if (acao.tipo === 'descartar') {
    const resto = { ...(acao.limites!.maximos as Record<string, number>) };
    const descarte: Record<string, number> = {};
    for (let i = 0; i < Number(acao.limites!.quantidade); i++) {
      const recurso = escolher(
        Object.keys(resto).filter((item) => resto[item]! > 0),
        sorteio,
      );
      resto[recurso]!--;
      descarte[recurso] = (descarte[recurso] ?? 0) + 1;
    }
    comando.recursos = descarte;
  } else if (acao.tipo === 'proporTroca') {
    const limites = acao.limites!;
    const maximos = limites.ofertaMaxima as Record<string, number>;
    const recursos = limites.recursos as string[];
    const dar = escolher(
      recursos.filter((recurso) => (maximos[recurso] ?? 0) > 0),
      sorteio,
    );
    const receber = escolher(
      recursos.filter((recurso) => recurso !== dar),
      sorteio,
    );
    comando.oferta = { [dar]: 1 };
    comando.pedido = { [receber]: 1 };
  }
  return comando;
}

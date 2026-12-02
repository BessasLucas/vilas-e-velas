/**
 * De onde vêm os pontos de cada jogador e quais pontos ainda estão em disputa, só com o que
 * a visão mostra. As parcelas somam exatamente os pontos visíveis do motor; Relíquias dos
 * rivais ficam ocultas até o fim.
 */
import { resolverRegras } from '@vivelas/conteudo';
import type { VisaoDinamica } from '@vivelas/protocolo';
import { lista, numero, objeto } from './dados';

export type ChaveParcela =
  | 'casas'
  | 'cabecotes'
  | 'bastioes'
  | 'pesquisas'
  | 'pioneiro'
  | 'maiorRede'
  | 'defensor'
  | 'contratos'
  | 'reliquias';

export interface ParcelaPontos {
  chave: ChaveParcela;
  quantidade: number;
  porUnidade: number;
  total: number;
  /** Pode ser tomada por outro jogador (Maior Rede) ou perdida (Cabeçote no ataque do Bando). */
  emRisco: boolean;
}

export function metaVitoria(visao: VisaoDinamica): number {
  return resolverRegras(visao.regras).definicoes.base.pontos.vitoria;
}

export function origemDosPontos(
  visao: VisaoDinamica,
  id: number,
): { parcelas: ParcelaPontos[]; visiveis: number; ocultas: number | null } {
  const definicoes = resolverRegras(visao.regras).definicoes;
  const p = definicoes.base.pontos;
  const jogador = visao.jogadores.find((j) => numero(j.id) === id);
  const construcoes = Object.values(visao.construcoes).map(objeto);
  const nivel = (n: number) =>
    construcoes.filter((c) => numero(c.dono) === id && numero(c.nivel) === n).length;
  const bando = visao.modulos.bando ? objeto(visao.modulos.bando) : null;
  const contratos = visao.modulos.contratos ? objeto(visao.modulos.contratos) : null;
  const parcela = (
    chave: ChaveParcela,
    quantidade: number,
    porUnidade: number,
    emRisco = false,
  ): ParcelaPontos => ({ chave, quantidade, porUnidade, total: quantidade * porUnidade, emRisco });
  const donoRede = objeto(visao.modulos.pontuacao).donoRede;
  const parcelas = [
    parcela('casas', nivel(1), p.casa),
    parcela('cabecotes', nivel(2), p.cabecote, !!bando),
    ...(bando ? [parcela('bastioes', nivel(3), definicoes.bando.pontosBastiao)] : []),
    parcela('pesquisas', lista(jogador?.tecnologias).length, p.tecnologia),
    parcela('pioneiro', numero(jogador?.pioneiro), p.pioneiro),
    parcela('maiorRede', donoRede === id ? 1 : 0, p.rede, true),
    ...(bando
      ? [parcela('defensor', numero(objeto(bando.defesas)[id]), definicoes.bando.pontosDefensor)]
      : []),
    ...(contratos
      ? [parcela('contratos', numero(objeto(objeto(contratos.jogadores)[id]).pontos), 1)]
      : []),
  ];
  const visiveis = numero(jogador?.pontos);
  // Relíquias: o próprio jogador vê o total; dos rivais, só no fim da partida.
  const total = jogador?.pontosFinais ?? jogador?.pontosTotais;
  const reliquias = typeof total === 'number' ? Math.max(0, total - visiveis) : null;
  if (reliquias !== null) parcelas.push(parcela('reliquias', reliquias / p.reliquia, p.reliquia));
  return {
    parcelas,
    visiveis,
    ocultas: reliquias === null ? numero(jogador?.totalCartas) : null,
  };
}

export interface PontoEmDisputa {
  chave: 'maiorRede' | 'defensor' | 'contratos';
  pontos: number;
  dono: number | null;
  /** Números para a frase: tamanho da rede do dono, mínimo, passos do Bando, contratos... */
  detalhes: Record<string, number>;
}

export function pontosEmDisputa(visao: VisaoDinamica): PontoEmDisputa[] {
  const definicoes = resolverRegras(visao.regras).definicoes;
  const donoRede = objeto(visao.modulos.pontuacao).donoRede;
  const dono = typeof donoRede === 'number' ? donoRede : null;
  const redes = visao.jogadores.map((j) => numero(j.maiorRede));
  const disputas: PontoEmDisputa[] = [
    {
      chave: 'maiorRede',
      pontos: definicoes.base.pontos.rede,
      dono,
      detalhes: {
        minimo: definicoes.base.redeMinima,
        tamanhoDono:
          dono === null ? 0 : numero(visao.jogadores.find((j) => j.id === dono)?.maiorRede),
        maior: Math.max(0, ...redes),
      },
    },
  ];
  if (visao.modulos.bando) {
    const bando = objeto(visao.modulos.bando);
    disputas.push({
      chave: 'defensor',
      pontos: definicoes.bando.pontosDefensor,
      dono: null,
      detalhes: { passo: numero(bando.passo), passos: definicoes.bando.passos },
    });
  }
  if (visao.modulos.contratos) {
    const abertos = lista(objeto(visao.modulos.contratos).abertos).map(objeto);
    const comPontos = abertos.filter((c) => numero(objeto(c.premio).pontos) > 0);
    if (comPontos.length)
      disputas.push({
        chave: 'contratos',
        pontos: Math.max(...comPontos.map((c) => numero(objeto(c.premio).pontos))),
        dono: null,
        detalhes: { quantidade: comPontos.length },
      });
  }
  return disputas;
}

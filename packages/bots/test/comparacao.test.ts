import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';

import { criarBot } from '../src/estrategia/index.js';

interface JogoHerdado {
  fase: string;
  turno: number;
}

interface RegrasHerdadas {
  novoJogo(config: {
    jogadores: { nome: string; bot: boolean }[];
    mapa: string;
    semente: number;
    enxame: boolean;
    contratos: boolean;
  }): JogoHerdado;
}

interface BotHerdado {
  jogar(jogo: JogoHerdado): unknown;
}

const carregar = createRequire(import.meta.url);
const regrasHerdadas = carregar('../../../js/regras.js') as RegrasHerdadas;
const botHerdado = carregar('../../../js/bot.js') as BotHerdado;

function criarSorteio(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let valor = estado;
    valor = Math.imul(valor ^ (valor >>> 15), valor | 1);
    valor ^= valor + Math.imul(valor ^ (valor >>> 7), valor | 61);
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
}

function turnosHerdado(indice: number): number {
  const combinacao = indice % 4;
  const jogo = regrasHerdadas.novoJogo({
    jogadores: Array.from({ length: 4 }, (_, id) => ({ nome: `Bot ${id + 1}`, bot: true })),
    mapa: ['pequeno', 'medio', 'grande'][indice % 3]!,
    semente: 70_000 + indice,
    enxame: !!(combinacao & 1),
    contratos: !!(combinacao & 2),
  });
  for (let jogada = 0; jogada < 30_000 && jogo.fase !== 'fim'; jogada++) botHerdado.jogar(jogo);
  if (jogo.fase !== 'fim') throw new Error(`herdadoNaoTerminou:${indice}:${jogo.turno}`);
  return jogo.turno;
}

function turnosNovo(indice: number): number {
  const combinacao = indice % 4;
  const modulos = [...(combinacao & 1 ? ['bando'] : []), ...(combinacao & 2 ? ['contratos'] : [])];
  let estado = criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos },
      mapa: { id: ['pequeno', 'medio', 'grande'][indice % 3]! },
      jogadores: Array.from({ length: 4 }, (_, id) => ({ id })),
    },
    { mapa: 80_000 + indice, jogo: (0xc2b2ae35 + indice * 65_537) >>> 0 },
  );
  const bots = Array.from({ length: 4 }, () => criarBot());
  const sorteios = Array.from({ length: 4 }, (_, id) => criarSorteio(90_000 + indice * 13 + id));
  for (let jogada = 0; jogada < 30_000 && estado.fase !== 'fim'; jogada++) {
    const atuais = pendencias(estado);
    const pendente =
      atuais.find((item) =>
        acoesLegais(estado, item.jogador).some((acao) => acao.tipo === 'responderTroca'),
      ) ?? atuais[0];
    if (!pendente) throw new Error(`novoSemPendencia:${indice}:${estado.fase}`);
    const comando = bots[pendente.jogador]!.decidir(
      visao(estado, pendente.jogador),
      acoesLegais(estado, pendente.jogador),
      sorteios[pendente.jogador]!,
    );
    const resultado = aplicar(estado, comando);
    if (!resultado.ok) throw new Error(JSON.stringify({ comando, erro: resultado.erro }));
    estado = resultado.estado;
  }
  if (estado.fase !== 'fim') throw new Error(`novoNaoTerminou:${indice}:${estado.turno}`);
  return estado.turno;
}

function mediana(valores: number[]): number {
  const ordem = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordem.length / 2);
  return ordem.length % 2 ? ordem[meio]! : (ordem[meio - 1]! + ordem[meio]!) / 2;
}

describe('comparacao com a estrategia herdada', () => {
  it('mantem a mediana de turnos no maximo 15% acima do legado', () => {
    const n = 20;
    const herdado = Array.from({ length: n }, (_, indice) => turnosHerdado(indice));
    const novo = Array.from({ length: n }, (_, indice) => turnosNovo(indice));
    const medianaHerdado = mediana(herdado);
    const medianaNovo = mediana(novo);
    const razao = medianaNovo / medianaHerdado;
    process.stdout.write(
      `${JSON.stringify({ comparacao: { n, medianaHerdado, medianaNovo, razao, minimoHerdado: Math.min(...herdado), maximoHerdado: Math.max(...herdado), minimoNovo: Math.min(...novo), maximoNovo: Math.max(...novo), herdado, novo } })}\n`,
    );
    expect(razao).toBeLessThanOrEqual(1.15);
  }, 120_000);
});

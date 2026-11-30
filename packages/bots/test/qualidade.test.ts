import { describe, expect, it } from 'vitest';

import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import type { AcaoLegal, Comando, Estado, Json, Visao } from '@vivelas/motor';

import { criarBot } from '../src/estrategia/index.js';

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

function escolher<T>(itens: readonly T[], sorteio: () => number): T {
  return itens[Math.min(itens.length - 1, Math.floor(sorteio() * itens.length))]!;
}

function idDoObservador(visaoAtual: Visao): number {
  return visaoAtual.jogadores.find((jogador) => Object.hasOwn(jogador, 'recursos'))!.id as number;
}

function comandoAleatorio(visaoAtual: Visao, acoes: AcaoLegal[], sorteio: () => number): Comando {
  const jogador = idDoObservador(visaoAtual);
  const disponiveis = acoes.filter(
    (acao) => acao.pagavel !== false && !acao.motivo && acao.tipo !== 'padrao',
  );
  if (!disponiveis.length) return { jogador, tipo: 'padrao' };
  const acao = escolher(disponiveis, sorteio);
  const comando: Comando = { jogador, tipo: acao.tipo };
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {}))
    comando[parametro] = escolher(valores, sorteio);
  if (acao.tipo === 'descartar') {
    const maximos = acao.limites!.maximos as Record<string, number>;
    const resto = { ...maximos };
    const descarte: Record<string, number> = {};
    for (let i = 0; i < Number(acao.limites!.quantidade); i++) {
      const recursos = Object.keys(resto).filter((recurso) => resto[recurso]! > 0);
      const recurso = escolher(recursos, sorteio);
      resto[recurso]!--;
      descarte[recurso] = (descarte[recurso] ?? 0) + 1;
    }
    comando.recursos = descarte;
  }
  if (acao.tipo === 'proporTroca') {
    const limites = acao.limites!;
    const ofertaMaxima = limites.ofertaMaxima as Record<string, number>;
    const recursos = limites.recursos as string[];
    const dar = escolher(
      recursos.filter((recurso) => (ofertaMaxima[recurso] ?? 0) > 0),
      sorteio,
    );
    const receber = escolher(
      recursos.filter((recurso) => recurso !== dar),
      sorteio,
    );
    comando.oferta = { [dar]: 1 } as Json;
    comando.pedido = { [receber]: 1 } as Json;
  }
  return comando;
}

function disputar(indice: number): Estado {
  const botNovo = indice % 4;
  let estado = criarPartida(
    {
      regras: {
        id: 'classico',
        versao: 1,
        modulos: indice % 2 ? ['bando', 'contratos'] : [],
      },
      mapa: { id: 'pequeno' },
      jogadores: Array.from({ length: 4 }, (_, id) => ({ id })),
    },
    { mapa: 10_000 + indice, jogo: (0x85ebca6b + indice * 97_409) >>> 0 },
  );
  const bot = criarBot();
  const sorteios = Array.from({ length: 4 }, (_, id) => criarSorteio(50_000 + indice * 11 + id));
  for (let jogada = 0; jogada < 30_000 && estado.fase !== 'fim'; jogada++) {
    const atuais = pendencias(estado);
    const pendente =
      atuais.find((item) =>
        acoesLegais(estado, item.jogador).some((acao) => acao.tipo === 'responderTroca'),
      ) ?? atuais[0];
    if (!pendente) throw new Error(`semPendencia:${estado.fase}`);
    const vista = visao(estado, pendente.jogador);
    const legais = acoesLegais(estado, pendente.jogador);
    const sorteio = sorteios[pendente.jogador]!;
    const comando =
      pendente.jogador === botNovo
        ? bot.decidir(vista, legais, sorteio)
        : comandoAleatorio(vista, legais, sorteio);
    const resultado = aplicar(estado, comando);
    if (!resultado.ok) throw new Error(JSON.stringify({ comando, erro: resultado.erro }));
    estado = resultado.estado;
  }
  return estado;
}

describe('qualidade contra bots aleatorios', () => {
  it('vence pelo menos 90% de 40 partidas com assentos alternados', () => {
    let vitorias = 0;
    const turnos: number[] = [];
    for (let indice = 0; indice < 40; indice++) {
      const final = disputar(indice);
      expect(final.fase, `partida ${indice}`).toBe('fim');
      if (final.vencedor === indice % 4) vitorias++;
      turnos.push(final.turno);
    }
    const taxa = vitorias / 40;
    process.stdout.write(
      `${JSON.stringify({ qualidade: { partidas: 40, vitorias, taxa, mediaTurnos: turnos.reduce((a, b) => a + b, 0) / turnos.length } })}\n`,
    );
    expect(taxa).toBeGreaterThanOrEqual(0.9);
  }, 600_000);
});

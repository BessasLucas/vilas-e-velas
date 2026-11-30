import { describe, expect, it } from 'vitest';

import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import type { Estado } from '@vivelas/motor';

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

function jogarPartida(estadoInicial: Estado, tipos?: Set<string>): Estado {
  const bots = new Map(estadoInicial.jogadores.map((jogador) => [jogador.id, criarBot()]));
  const sorteios = new Map(
    estadoInicial.jogadores.map((jogador) => [jogador.id, criarSorteio(1000 + jogador.id)]),
  );
  let estado = estadoInicial;
  for (let jogada = 0; jogada < 20_000 && estado.fase !== 'fim' && estado.turno < 400; jogada++) {
    const listaPendencias = pendencias(estado);
    const pendente =
      listaPendencias.find((item) =>
        acoesLegais(estado, item.jogador).some((acao) => acao.tipo === 'responderTroca'),
      ) ?? listaPendencias[0];
    if (!pendente) throw new Error(`semPendencia:${estado.fase}`);
    const comando = bots
      .get(pendente.jogador)!
      .decidir(
        visao(estado, pendente.jogador),
        acoesLegais(estado, pendente.jogador),
        sorteios.get(pendente.jogador)!,
      );
    tipos?.add(comando.tipo);
    const resultado = aplicar(estado, comando);
    if (!resultado.ok) throw new Error(JSON.stringify({ comando, erro: resultado.erro }));
    estado = resultado.estado;
  }
  return estado;
}

describe('partidas completas de bots', () => {
  it('termina uma partida-base em menos de 400 turnos', () => {
    const final = jogarPartida(
      criarPartida(
        {
          regras: { id: 'classico', versao: 1, modulos: [] },
          mapa: { id: 'pequeno' },
          jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }],
        },
        { mapa: 31, jogo: 47 },
      ),
    );

    expect(final.fase).toBe('fim');
    expect(final.vencedor).not.toBeNull();
    expect(final.turno).toBeLessThan(400);
  });

  it('conclui 72 partidas em 3 formatos, com 2 a 4 jogadores e todas as combinacoes de modulos', () => {
    const turnos: number[] = [];
    const tipos = new Set<string>();
    let indice = 0;
    for (const mapa of ['pequeno', 'medio', 'grande']) {
      for (const quantidade of [2, 3, 4]) {
        for (const modulos of [[], ['bando'], ['contratos'], ['bando', 'contratos']]) {
          for (let repeticao = 0; repeticao < 2; repeticao++, indice++) {
            const final = jogarPartida(
              criarPartida(
                {
                  regras: { id: 'classico', versao: 1, modulos },
                  mapa: { id: mapa },
                  jogadores: Array.from({ length: quantidade }, (_, id) => ({ id })),
                },
                { mapa: 100 + indice, jogo: (0x9e3779b9 + indice * 65_537) >>> 0 },
              ),
              tipos,
            );
            expect(final.fase, `${mapa}/${quantidade}/${modulos.join('+')}/${repeticao}`).toBe(
              'fim',
            );
            expect(final.vencedor).not.toBeNull();
            expect(final.turno).toBeLessThan(400);
            turnos.push(final.turno);
          }
        }
      }
    }
    process.stdout.write(
      `${JSON.stringify({ botsCompletas: { partidas: turnos.length, maiorTurno: Math.max(...turnos), mediaTurnos: turnos.reduce((a, b) => a + b, 0) / turnos.length, tipos: [...tipos].sort() } })}\n`,
    );
    expect(turnos).toHaveLength(72);
    expect(tipos).toEqual(
      new Set([
        'ativar',
        'ativarTerreno',
        'cancelarTroca',
        'colocarCasaInicial',
        'colocarLigacaoInicial',
        'comprarCarta',
        'construirCasa',
        'construirLigacao',
        'descartar',
        'encerrarTurno',
        'entregarContrato',
        'escolherRecurso',
        'evoluir',
        'expulsarCavalaria',
        'fecharTroca',
        'fortificar',
        'jogarCarta',
        'moverBarco',
        'moverCavalaria',
        'moverSentinela',
        'pesquisar',
        'promover',
        'proporTroca',
        'recrutar',
        'responderTroca',
        'rolar',
        'roubar',
        'trocarBanco',
      ]),
    );
  }, 600_000);
});

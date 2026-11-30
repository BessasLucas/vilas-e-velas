import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { aplicar, criarPartida } from '../../src/index.js';
import { criarOraculo, Regras } from './oraculo.js';

const carregar = createRequire(import.meta.url);
const servidor = carregar('../../../../online/motor.cjs') as {
  aplicarAcao(
    estado: Record<string, unknown>,
    assento: number,
    acao: { tipo: string; args: unknown[] },
  ): unknown;
};

describe('fronteira de formato do servidor herdado', () => {
  it('pedido de troca acima de cinco é recusado pelo servidor e pela API nova, embora a função local aceite', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 1, jogo: 2 },
    );
    estado.fase = 'acoes';
    estado.jogadores[0]!.recursos.madeira = 1;
    const antigo = criarOraculo(estado, 2);
    antigo.fase = 'acoes';
    antigo.jogadores[0].recursos.flora = 1;
    const compacto = JSON.parse(JSON.stringify(antigo)) as Record<string, unknown>;
    for (const chave of ['setores', 'mares', 'vertices', 'arestas', 'entrepostos', 'rng'])
      delete compacto[chave];
    compacto.construcoes = [];
    compacto.ligacoes = [];
    expect(Regras.proporTroca(antigo, { flora: 1 }, { concreto: 6 })).toBe(true);
    expect(() =>
      servidor.aplicarAcao(compacto, 0, {
        tipo: 'proporTroca',
        args: [{ flora: 1 }, { concreto: 6 }],
      }),
    ).toThrow('Argumentos da jogada inválidos');
    expect(
      aplicar(estado, {
        jogador: 0,
        tipo: 'proporTroca',
        oferta: { madeira: 1 },
        pedido: { pedra: 6 },
      }).ok,
    ).toBe(false);
    expect(
      aplicar(estado, {
        jogador: 0,
        tipo: 'proporTroca',
        oferta: { madeira: 1 },
        pedido: { pedra: 5 },
      }).ok,
    ).toBe(true);
  });
});

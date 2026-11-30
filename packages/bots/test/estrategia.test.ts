import { describe, expect, expectTypeOf, it } from 'vitest';

import { acoesLegais, aplicar, criarPartida, visao } from '@vivelas/motor';
import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';

import { criarBot } from '../src/estrategia/index.js';

describe('estrategia publica do bot', () => {
  it('expoe uma fabrica de bots', async () => {
    const estrategia = await import('../src/estrategia/index.js');

    expect(estrategia.criarBot).toBeTypeOf('function');
  });

  it('devolve uma jogada aceita pelo motor para o proprio assento', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: ['bando', 'contratos'] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 17 }, { id: 29 }, { id: 41 }],
      },
      { mapa: 13, jogo: 21 },
    );
    const comando = criarBot().decidir(visao(estado, 17), acoesLegais(estado, 17), () => 0.25);

    expect(comando.jogador).toBe(17);
    expect(aplicar(estado, comando).ok).toBe(true);
  });

  it('e deterministico para as mesmas entradas e o mesmo sorteio', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: ['bando', 'contratos'] },
        mapa: { id: 'medio' },
        jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }],
      },
      { mapa: 91, jogo: 117 },
    );
    const vista = visao(estado, 0);
    const legais = acoesLegais(estado, 0);
    const sequencia = () => {
      let indice = 0;
      const valores = [0.73, 0.12, 0.91, 0.44];
      return () => valores[indice++ % valores.length]!;
    };

    expect(criarBot().decidir(vista, legais, sequencia())).toEqual(
      criarBot().decidir(vista, legais, sequencia()),
    );
  });

  it('usa o assento identificado pela visao recebida e ignora campos alheios', () => {
    let estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 7 }, { id: 31 }],
      },
      { mapa: 5, jogo: 8 },
    );
    for (let etapa = 0; etapa < 2; etapa++) {
      const resultado = aplicar(estado, { jogador: 7, tipo: 'padrao' });
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      estado = resultado.estado;
    }
    const vista = visao(estado, 31) as Visao & { segredo?: never };
    Object.defineProperty(vista, 'segredo', {
      get: () => {
        throw new Error('segredoLido');
      },
    });

    const comando = criarBot().decidir(vista, acoesLegais(estado, 31), () => 0.5);

    expect(comando.jogador).toBe(31);
    expect(aplicar(estado, comando).ok).toBe(true);
  });

  it('preserva a interface tipada somente por Visao e AcaoLegal', () => {
    expectTypeOf<Parameters<ReturnType<typeof criarBot>['decidir']>>().toEqualTypeOf<
      [Visao, AcaoLegal[], () => number]
    >();
    expectTypeOf<ReturnType<ReturnType<typeof criarBot>['decidir']>>().toEqualTypeOf<Comando>();
  });

  it('usa padrao quando nao ha outra acao disponivel', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 144, jogo: 233 },
    );

    expect(criarBot().decidir(visao(estado, 0), [{ tipo: 'padrao' }], () => 0)).toEqual({
      jogador: 0,
      tipo: 'padrao',
    });
  });
});

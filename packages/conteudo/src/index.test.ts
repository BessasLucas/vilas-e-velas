import { describe, expect, it } from 'vitest';

import {
  classicoV1,
  mapasV1,
  recursosBasicos,
  resolverMapa,
  resolverRegras,
  versaoPacote,
} from './index.js';

describe('conteúdo versionado', () => {
  it('mantém classico versão 1 resolvível e sem apresentação', () => {
    const regras = resolverRegras({ id: 'classico', versao: 1 });
    expect(versaoPacote).toBe('0.0.0');
    expect(regras).toEqual(classicoV1);
    expect(regras.minJogadores).toBe(2);
    expect(regras.maxJogadores).toBe(4);
    expect(regras.definicoes.base.cartas.reliquia).toEqual({ quantidade: 4, passiva: true });
    expect(Object.values(regras.definicoes.base.cartas).reduce((s, c) => s + c.quantidade, 0)).toBe(
      24,
    );
    expect(JSON.parse(JSON.stringify(regras))).toEqual(regras);
    expect(JSON.stringify(regras)).not.toMatch(/nome|descricao|premioTexto/);
  });

  it('isola as definições resolvidas e congela os dados publicados em profundidade', () => {
    const regras = resolverRegras({ id: 'classico', versao: 1 });
    regras.definicoes.base.custos.cabecote.pedra = 999;
    expect(
      resolverRegras({ id: 'classico', versao: 1 }).definicoes.base.custos.cabecote.pedra,
    ).toBe(3);
    expect(() => {
      classicoV1.definicoes.base.custos.cabecote.pedra = 999;
    }).toThrow();
    expect(() => {
      recursosBasicos.push('pedra');
    }).toThrow();
    expect(() => {
      mapasV1.grande.pesosTerreno.madeira = 999;
    }).toThrow();
  });

  it('resolve os três formatos mantendo os dados anteriores independentes', () => {
    expect(resolverMapa({ id: 'pequeno' })).toMatchObject({
      versao: 1,
      raio: 4,
      terra: 24,
      ilhas: 2,
      ilhotas: 1,
      desertos: 2,
      entrepostos: 4,
    });
    expect(resolverMapa({ id: 'medio' })).toMatchObject({
      versao: 1,
      raio: 4,
      terra: 32,
      ilhas: 3,
      ilhotas: 2,
      desertos: 3,
      entrepostos: 5,
    });
    expect(resolverMapa({ id: 'grande' })).toMatchObject({
      versao: 1,
      raio: 5,
      terra: 46,
      ilhas: 4,
      ilhotas: 2,
      desertos: 2,
      entrepostos: 7,
    });
    const mapa = resolverMapa({ id: 'medio' });
    mapa.sequenciaNumeros[0] = 99;
    expect(resolverMapa({ id: 'medio', versao: 1 }).sequenciaNumeros[0]).toBe(6);
  });

  it('recusa referências desconhecidas e não confunde nomes herdados do protótipo com registros', () => {
    for (const id of ['inexistente', '__proto__', 'constructor', 'toString']) {
      expect(() => resolverMapa({ id })).toThrow('mapaDesconhecido');
      expect(() => resolverRegras({ id, versao: 1 })).toThrow('regrasDesconhecidas');
    }
    expect(() => resolverRegras({ id: 'classico', versao: 2 })).toThrow('regrasDesconhecidas');
    expect(() => resolverMapa({ id: 'medio', versao: 2 })).toThrow('mapaDesconhecido');
  });
});

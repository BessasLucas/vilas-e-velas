import { describe, expect, it } from 'vitest';

import {
  classicoV1,
  mapasV1,
  recursosBasicos,
  resolverMapa,
  resolverRegras,
  resolverRegrasAtuais,
  resolverEstiloMapa,
  estilosMapaV1,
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
    expect(() => resolverRegras({ id: 'classico', versao: 5 })).toThrow('regrasDesconhecidas');
    expect(() => resolverMapa({ id: 'medio', versao: 2 })).toThrow('mapaDesconhecido');
  });
  it('resolve a edição atual e mantém os quatro custos publicados de cada versão isolados', () => {
    const atual = resolverRegrasAtuais('classico');
    expect(atual.versao).toBe(4);
    expect(atual.definicoes.base.tecnologias).toEqual({
      engenharia: { custo: { pedra: 2, barro: 3 } },
      abrigos: { custo: { barro: 2, feno: 2, ovelha: 1 } },
      mercado: { custo: { pedra: 2, madeira: 3 } },
      batedores: { custo: { feno: 3, pedra: 2 } },
    });
    for (const tecnologia of Object.values(atual.definicoes.base.tecnologias))
      expect(Object.values(tecnologia.custo).reduce((a, b) => a + b, 0)).toBe(5);
    for (const tecnologia of Object.values(
      resolverRegras({ id: 'classico', versao: 1 }).definicoes.base.tecnologias,
    ))
      expect(Object.values(tecnologia.custo).reduce((a, b) => a + b, 0)).toBe(4);
    atual.definicoes.base.tecnologias.engenharia.custo.barro = 99;
    expect(
      resolverRegrasAtuais('classico').definicoes.base.tecnologias.engenharia.custo.barro,
    ).toBe(3);
    expect(() => resolverRegrasAtuais('__proto__')).toThrow('regrasDesconhecidas');
  });
  it('a edição 3 só liga o sorteio da ordem e preserva as edições 1 e 2', () => {
    const v2 = resolverRegras({ id: 'classico', versao: 2 });
    const v3 = resolverRegras({ id: 'classico', versao: 3 });
    expect(v3.definicoes.base.preparacao).toEqual({
      ...v2.definicoes.base.preparacao,
      sorteioOrdem: true,
    });
    expect({
      ...v3,
      versao: 2,
      definicoes: {
        ...v3.definicoes,
        base: { ...v3.definicoes.base, preparacao: v2.definicoes.base.preparacao },
      },
    }).toEqual(v2);
    expect(v2.definicoes.base.preparacao.sorteioOrdem).toBeUndefined();
    expect(
      resolverRegras({ id: 'classico', versao: 1 }).definicoes.base.preparacao.sorteioOrdem,
    ).toBeUndefined();
  });
  it('a edição 4 só acrescenta a qualidade do mapa e preserva a 3', () => {
    const v3 = resolverRegras({ id: 'classico', versao: 3 });
    const v4 = resolverRegras({ id: 'classico', versao: 4 });
    const { qualidadeMapa, ...resto } = v4.definicoes.base;
    expect(qualidadeMapa).toEqual({
      pontosBonsMinimos: { pequeno: 5, medio: 6, grande: 9 },
      chanceMinima: 10,
      tentativas: 40,
      ajustesEstilo: { cordilheira: { expoenteFronteira: 1 } },
    });
    expect({ ...v4, versao: 3, definicoes: { ...v4.definicoes, base: resto } }).toEqual(v3);
    for (const versao of [1, 2, 3])
      expect(
        resolverRegras({ id: 'classico', versao }).definicoes.base.qualidadeMapa,
      ).toBeUndefined();
  });
  it('mantém estilos como dados isolados e recusa nomes desconhecidos', () => {
    expect(Object.keys(estilosMapaV1)).toEqual([
      'marAberto',
      'terraFirme',
      'ilhasIrmas',
      'cordilheira',
      'passagem',
      'sertao',
    ]);
    const estilo = resolverEstiloMapa('terraFirme');
    estilo.principal = 99;
    expect(resolverEstiloMapa('terraFirme').principal).toBe(3.4);
    expect(() => resolverEstiloMapa('sorteado')).toThrow('estiloDesconhecido');
    expect(() => resolverEstiloMapa('__proto__')).toThrow('estiloDesconhecido');
    expect(() => {
      estilosMapaV1.sertao.desertos = 99;
    }).toThrow();
  });
});

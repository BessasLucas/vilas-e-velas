import { describe, expect, it } from 'vitest';
import type { AcaoLegal } from '@vivelas/motor';
import { aplicar } from '@vivelas/motor';
import { validarMensagemServidor } from '@vivelas/protocolo';
import { criarCenario, nomesCenarios, primeiroComando } from '../../test/cenarios';
import {
  escolherAlvo,
  lista,
  numero,
  objeto,
  parametroMapa,
  parametrosCompletos,
  parametrosIniciais,
  pontoAlvo,
} from './dados';

const alvo = { id: '0_0', x: 100, y: 200 };

describe('alvos medidos em pixels de tela', () => {
  it.each([
    [22, 0],
    [-22, 0],
    [0, 22],
    [0, -22],
    [22, 22],
    [-22, -22],
  ])('mantém toda a área mínima de 44 × 44 em %s, %s', (dx, dy) => {
    expect(escolherAlvo([alvo], alvo.x + dx, alvo.y + dy)).toEqual({ tipo: 'alvo', alvo });
  });
  it.each([
    [22.01, 0],
    [-22.01, 0],
    [0, 22.01],
    [0, -22.01],
  ])('não captura um toque fora da área em %s, %s', (dx, dy) => {
    expect(escolherAlvo([alvo], alvo.x + dx, alvo.y + dy)).toBeNull();
  });
  it('aproxima quando duas escolhas têm distância parecida', () => {
    expect(escolherAlvo([alvo, { id: '1_0', x: 120, y: 200 }], 111, 200)).toEqual({
      tipo: 'aproximar',
    });
  });
  it('seleciona o ponto claramente mais próximo, sem depender da ordem do SVG', () => {
    const vizinho = { id: '1_0', x: 120, y: 200 };
    expect(escolherAlvo([vizinho, alvo], 103, 200)).toEqual({ tipo: 'alvo', alvo });
  });
  it('mede a área depois da projeção da câmera, tanto perto quanto longe', () => {
    for (const zoom of [0.5, 1, 3]) {
      const projetado = { ...alvo, x: alvo.x * zoom, y: alvo.y * zoom };
      expect(escolherAlvo([projetado], projetado.x + 21, projetado.y)).toEqual({
        tipo: 'alvo',
        alvo: projetado,
      });
      expect(escolherAlvo([projetado], projetado.x + 23, projetado.y)).toBeNull();
    }
  });
});

describe('parâmetros vindos de ações legais', () => {
  const mover: AcaoLegal = {
    tipo: 'moverBarco',
    alvos: { origem: ['1_0|2_1'], destino: ['2_1|3_1', '3_1|4_2'] },
  };
  it('pré-seleciona só parâmetros de alternativa única', () => {
    expect(parametrosIniciais(mover)).toEqual({ origem: '1_0|2_1' });
    expect(parametrosIniciais({ tipo: 'rolar' })).toEqual({});
  });
  it('escolhe o destino no mapa e conserva a origem restrita pelo motor', () => {
    expect(parametroMapa(mover)).toBe('destino');
    expect(parametroMapa({ tipo: 'moverCavalaria', alvos: { terreno: [1, 2] } })).toBe('terreno');
    expect(parametroMapa({ tipo: 'escolherRecurso', alvos: { recurso: ['feno'] } })).toBeNull();
  });
  it('impede confirmar antes de cada alvo corresponder à lista recebida', () => {
    expect(parametrosCompletos(mover, parametrosIniciais(mover))).toBe(false);
    expect(parametrosCompletos(mover, { origem: '1_0|2_1', destino: '2_1|3_1' })).toBe(true);
    expect(parametrosCompletos(mover, { origem: '9_9|8_8', destino: '2_1|3_1' })).toBe(false);
    expect(parametrosCompletos({ tipo: 'rolar' }, {})).toBe(true);
  });
  it('lê a geografia recebida e projeta vértices, arestas e terrenos sem recriar topologia', () => {
    const geo = criarCenario('fundacao').mensagem.geografia!;
    const vertice = Object.values(geo.vertices)[0]!;
    const aresta = Object.values(geo.arestas)[0]!;
    const terreno = geo.terrenos[0]!;
    expect(pontoAlvo(geo, 'vertice', vertice.id)).toEqual({ x: vertice.x, y: vertice.y * 0.72 });
    expect(pontoAlvo(geo, 'aresta', aresta.id)).toEqual({
      x: (geo.vertices[aresta.a]!.x + geo.vertices[aresta.b]!.x) / 2,
      y: (geo.vertices[aresta.a]!.y + geo.vertices[aresta.b]!.y) * 0.36,
    });
    expect(pontoAlvo(geo, 'terreno', terreno.id)).toEqual({ x: terreno.x, y: terreno.y * 0.72 });
    expect(pontoAlvo(geo, 'vertice', 'inexistente')).toBeNull();
  });
  it('normaliza projeções opcionais sem inventar informação', () => {
    expect(objeto(null)).toEqual({});
    expect(objeto([1])).toEqual({});
    expect(objeto({ pedra: 2 })).toEqual({ pedra: 2 });
    expect(lista({ pedra: 2 })).toEqual([]);
    expect(lista([1, 2])).toEqual([1, 2]);
    expect(numero(undefined)).toBe(0);
    expect(numero(3)).toBe(3);
  });
});

describe('bancada de cenas da mesa', () => {
  it.each(nomesCenarios)(
    '%s é uma fotografia válida do protocolo, sem sementes nem mãos rivais',
    (nome) => {
      const { mensagem } = criarCenario(nome);
      expect(validarMensagemServidor(mensagem).ok).toBe(true);
      if (mensagem.visao) {
        expect(mensagem.visao).not.toHaveProperty('sementeMapa');
        expect(mensagem.visao).not.toHaveProperty('rng');
      }
      for (const jogador of mensagem.visao?.jogadores ?? []) {
        if (jogador.id !== mensagem.assento) expect(jogador).not.toHaveProperty('recursos');
      }
    },
  );
  it.each([
    ['cavalaria', 'moverCavalaria'],
    ['vitima', 'roubar'],
    ['recurso', 'escolherRecurso'],
    ['safra', 'ativarTerreno'],
    ['troca', 'responderTroca'],
  ] as const)('%s permite resolver a escolha usando os alvos reais do motor', (nome, tipo) => {
    const cenario = criarCenario(nome);
    expect(aplicar(cenario.estado, primeiroComando(cenario, tipo)).ok).toBe(true);
  });
});

describe('toque ao longo de arestas', () => {
  const aresta = {
    id: 'a',
    x: 100,
    y: 80,
    segmento: { a: { x: 20, y: 80 }, b: { x: 180, y: 80 } },
  };
  it('aceita a ponta e uma faixa de 44 pixels mesmo longe do centro da aresta', () => {
    expect(escolherAlvo([aresta], 25, 100)).toEqual({ tipo: 'alvo', alvo: aresta });
    expect(escolherAlvo([aresta], 25, 103)).toBeNull();
  });
  it('amplia em vez de adivinhar quando duas arestas disputam o toque', () => {
    const vizinha = {
      id: 'b',
      x: 180,
      y: 150,
      segmento: { a: { x: 180, y: 80 }, b: { x: 180, y: 220 } },
    };
    expect(escolherAlvo([aresta, vizinha], 180, 80)).toEqual({ tipo: 'aproximar' });
    expect(escolherAlvo([aresta, vizinha], 150, 80)).toEqual({ tipo: 'alvo', alvo: aresta });
  });
});

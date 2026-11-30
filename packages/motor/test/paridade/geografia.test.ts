import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import { resolverMapa } from '@vivelas/conteudo';
import type { RecursoBasico, TipoTerreno } from '@vivelas/conteudo';
import { criarRng, sortear } from '../../src/aleatorio.js';
import { compactarGeografia, gerarGeografia, restaurarGeografia } from '../../src/geografia.js';
import type { Aresta, Geografia, Terreno, Vertice } from '../../src/geografia.js';

const carregar = createRequire(import.meta.url);
interface GeografiaHerdada {
  formato: string;
  setores: Array<Omit<Terreno, 'tipo'> & { tipo: string }>;
  mares: Geografia['mares'];
  vertices: Record<
    string,
    Omit<Vertice, 'terrenos' | 'entreposto'> & {
      setores: number[];
      entreposto: string | null;
      dono: null;
      nivel: number;
    }
  >;
  arestas: Record<string, Aresta & { dono: null; peca: null }>;
  entrepostos: Array<Omit<Geografia['entrepostos'][number], 'recurso'> & { recurso: string }>;
}
const tabuleiro = carregar('../../../../js/tabuleiro.js') as {
  criarRng(semente: number): (() => number) & { estado(): number };
  criarTabuleiro(rng: () => number, formato: string): GeografiaHerdada;
};
const tipos: Record<string, TipoTerreno> = {
  concreto: 'pedreira',
  minerio: 'barreiro',
  cereal: 'campina',
  flora: 'floresta',
  comida: 'pasto',
  ouro: 'garimpo',
  vazio: 'deserto',
};
const recursos: Record<string, RecursoBasico> = {
  concreto: 'pedra',
  minerio: 'barro',
  cereal: 'feno',
  flora: 'madeira',
  comida: 'ovelha',
};

function traduzir(herdado: GeografiaHerdada): Geografia {
  return {
    formato: herdado.formato,
    terrenos: herdado.setores.map((t) => ({ ...t, tipo: tipos[t.tipo]! })),
    mares: herdado.mares,
    vertices: Object.fromEntries(
      Object.entries(herdado.vertices).map(([id, v]) => {
        const { setores, entreposto, dono: _dono, nivel: _nivel, ...geografia } = v;
        void _dono;
        void _nivel;
        return [
          id,
          {
            ...geografia,
            terrenos: setores,
            entreposto: entreposto === null ? null : recursos[entreposto]!,
          },
        ];
      }),
    ),
    arestas: Object.fromEntries(
      Object.entries(herdado.arestas).map(([id, a]) => {
        const { dono: _dono, peca: _peca, ...geografia } = a;
        void _dono;
        void _peca;
        return [id, geografia];
      }),
    ),
    entrepostos: herdado.entrepostos.map((e) => ({ ...e, recurso: recursos[e.recurso]! })),
  };
}

describe('geografia em paridade', () => {
  for (const formato of ['pequeno', 'medio', 'grande']) {
    it(`${formato}: 300 sementes preservam terrenos, mares, IDs, coordenadas e entrepostos`, () => {
      const definicao = resolverMapa({ id: formato });
      let tempo = 0;
      let tempoRestauracao = 0;
      let tamanhoCompacto = 0;
      for (let semente = 0; semente < 300; semente++) {
        const inicio = performance.now();
        const novo = gerarGeografia(definicao, semente);
        tempo += performance.now() - inicio;
        const anterior = traduzir(tabuleiro.criarTabuleiro(tabuleiro.criarRng(semente), formato));
        const compacta = compactarGeografia(novo);
        tamanhoCompacto += JSON.stringify(compacta).length;
        const inicioRestauracao = performance.now();
        const restaurada = restaurarGeografia(
          JSON.parse(JSON.stringify(compacta)) as typeof compacta,
          definicao,
        );
        tempoRestauracao += performance.now() - inicioRestauracao;
        expect(restaurada, `restauração: formato=${formato}; semente=${semente}`).toEqual(novo);
        expect(novo, `formato=${formato}; semente=${semente}`).toEqual(anterior);
      }
      console.info(
        `Geografia ${formato}: 300 sementes, geração média ${(tempo / 300).toFixed(3)} ms; restauração ${(tempoRestauracao / 300).toFixed(3)} ms; compacto ${(tamanhoCompacto / 300).toFixed(0)} bytes.`,
      );
    }, 30_000);
  }

  it('gera e restaura sem alterar parâmetros congelados nem compartilhar estruturas mutáveis', () => {
    const congelar = <T>(valor: T): T => {
      if (valor !== null && typeof valor === 'object') {
        Object.values(valor).forEach(congelar);
        Object.freeze(valor);
      }
      return valor;
    };
    const definicao = congelar(resolverMapa({ id: 'grande' }));
    const geografia = gerarGeografia(definicao, 0xffffffff);
    const compacta = congelar(compactarGeografia(geografia));
    const antes = JSON.stringify(compacta);
    const restaurada = restaurarGeografia(compacta, definicao);
    expect(restaurada).toEqual(geografia);
    restaurada.terrenos[0]!.vizinhos.length = 0;
    restaurada.entrepostos[0]!.vertices.length = 0;
    restaurada.vertices = {};
    geografia.terrenos.length = 0;
    expect(JSON.stringify(compacta)).toBe(antes);
    expect(restaurarGeografia(compacta, definicao).terrenos).toHaveLength(definicao.terra);
  });

  it('mulberry32 conserva a sequência e o estado após JSON', () => {
    for (const semente of [0, 1, 46, 0xffffffff]) {
      const novo = criarRng(semente);
      const antigo = tabuleiro.criarRng(semente);
      for (let i = 0; i < 1000; i++) {
        expect(sortear(novo)).toBe(antigo());
        expect(novo.estado).toBe(antigo.estado());
      }
      const restaurado = JSON.parse(JSON.stringify(novo)) as typeof novo;
      expect(sortear(restaurado)).toBe(antigo());
    }
  });
});

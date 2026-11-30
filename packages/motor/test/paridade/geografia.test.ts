import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import { resolverMapa, estilosMapaV1, resolverEstiloMapa } from '@vivelas/conteudo';
import type { EstiloMapa, RecursoBasico, TipoTerreno } from '@vivelas/conteudo';
import { criarRng, sortear } from '../../src/aleatorio.js';
import { compactarGeografia, gerarGeografia, restaurarGeografia } from '../../src/geografia.js';
import type { Aresta, Geografia, Terreno, Vertice } from '../../src/geografia.js';
import { planoDoMapa, sortearEstilo } from '../../src/geografia-estilos.js';
import { estilosLegado } from './oraculo.js';

const carregar = createRequire(import.meta.url);
interface GeografiaHerdada {
  formato: string;
  estilo: string;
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
  criarTabuleiro(rng: () => number, formato: string, estilo: string): GeografiaHerdada;
  sortearEstilo(semente: number): string;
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
    estilo: Object.entries(estilosLegado).find(
      ([, legado]) => legado === herdado.estilo,
    )![0] as EstiloMapa,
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
  for (const formato of ['pequeno', 'medio', 'grande'])
    for (const estilo of Object.keys(estilosMapaV1) as EstiloMapa[]) {
      const quantidadeSementes = estilo === 'marAberto' ? 300 : 50;
      it(`${formato}/${estilo}: ${quantidadeSementes} sementes preservam terrenos, mares, IDs, coordenadas e entrepostos`, () => {
        const definicao = resolverMapa({ id: formato });
        let tempo = 0;
        let tempoRestauracao = 0;
        let tamanhoCompacto = 0;
        for (let semente = 0; semente < quantidadeSementes; semente++) {
          const inicio = performance.now();
          const novo = gerarGeografia(definicao, semente, estilo);
          tempo += performance.now() - inicio;
          const anterior = traduzir(
            tabuleiro.criarTabuleiro(tabuleiro.criarRng(semente), formato, estilosLegado[estilo]),
          );
          const plano = planoDoMapa(definicao, resolverEstiloMapa(estilo));
          expect(novo.terrenos).toHaveLength(plano.terra);
          expect(novo.terrenos.filter((t) => t.tipo === 'deserto')).toHaveLength(plano.desertos);
          expect(novo.entrepostos).toHaveLength(plano.entrepostos);
          expect(
            novo.terrenos.every((t) =>
              t.vizinhos.every((id) => novo.terrenos[id]!.ilha === t.ilha),
            ),
          ).toBe(true);
          for (const ilha of new Set(novo.terrenos.map((t) => t.ilha))) {
            const terrenos = novo.terrenos.filter((t) => t.ilha === ilha);
            if (terrenos[0]!.ilhota) {
              expect(terrenos.filter((t) => t.tipo === 'garimpo')).toHaveLength(1);
              expect(terrenos.some((t) => t.tipo === 'deserto')).toBe(false);
            }
            const visitados = new Set<number>([terrenos[0]!.id]);
            for (const id of visitados)
              for (const vizinho of novo.terrenos[id]!.vizinhos) visitados.add(vizinho);
            expect(visitados.size).toBe(terrenos.length);
          }
          for (const entreposto of novo.entrepostos) {
            const aresta = novo.arestas[[...entreposto.vertices].sort().join('|')]!;
            expect(aresta.terras).toBe(1);
            expect(aresta.mar).not.toBeNull();
          }
          if (estilo === 'sertao') {
            const desertos = novo.terrenos.filter((t) => t.tipo === 'deserto');
            expect(desertos.every((t) => t.ilha === 0)).toBe(true);
            const faixa = new Set([desertos[0]!.id]);
            for (const id of faixa)
              for (const vizinho of novo.terrenos[id]!.vizinhos)
                if (novo.terrenos[vizinho]!.tipo === 'deserto') faixa.add(vizinho);
            expect(faixa.size).toBe(desertos.length);
          }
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
          `Geografia ${formato}/${estilo}: ${quantidadeSementes} sementes, geração média ${(tempo / quantidadeSementes).toFixed(3)} ms; restauração ${(tempoRestauracao / quantidadeSementes).toFixed(3)} ms; compacto ${(tamanhoCompacto / quantidadeSementes).toFixed(0)} bytes.`,
        );
      }, 180_000);
    }

  it('sorteio dos seis estilos usa a mesma mistura publicada sem consumir RNG', () => {
    for (const semente of [
      0,
      1,
      46,
      987654321,
      0xffffffff,
      ...Array.from({ length: 1000 }, (_, i) => i * 7919),
    ]) {
      expect(estilosLegado[sortearEstilo(semente)]).toBe(tabuleiro.sortearEstilo(semente));
    }
  });

  it('preserva cotas iguais sem prometer o mesmo tamanho final em Ilhas Irmãs e Passagem', () => {
    for (const [estilo, semente] of [
      ['ilhasIrmas', 1],
      ['passagem', 0],
    ] as const) {
      const mapa = gerarGeografia(resolverMapa({ id: 'medio' }), semente, estilo);
      const tamanhos = [...new Set(mapa.terrenos.filter((t) => !t.ilhota).map((t) => t.ilha))].map(
        (ilha) => mapa.terrenos.filter((t) => t.ilha === ilha).length,
      );
      expect(Math.max(...tamanhos) - Math.min(...tamanhos)).toBeGreaterThan(1);
      expect(mapa).toEqual(
        traduzir(
          tabuleiro.criarTabuleiro(tabuleiro.criarRng(semente), 'medio', estilosLegado[estilo]),
        ),
      );
    }
  });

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
